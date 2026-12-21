const { spawn: defaultSpawn, execFile: defaultExecFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { claudePrompt } = require('./ai-prompt.cjs');
const { claudeChildPath, findClaude: lookUpClaude } = require('./claude-path.cjs');

const CLAUDE_MODELS = new Set(['', 'sonnet', 'opus', 'haiku']);
const CLAUDE_TIMEOUT_MS = 5 * 60_000;

function createClaude({
  dir,
  spawn = defaultSpawn,
  execFile = defaultExecFile,
  findClaude: findClaudeImpl = lookUpClaude,
  platform = process.platform,
  home = os.homedir(),
  env = process.env,
  tmpdir = os.tmpdir(),
  now = Date.now,
}) {
  let claudePath;
  let claudeStatusCache = null;
  let lastRecheck = 0;

  function makeClaudeDir() {
    fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });

    return fs.mkdtempSync(path.join(dir(), 'claude-'));
  }

  function claudeEnv() {
    const childEnv = { ...env };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    if (claudePath && platform !== 'win32') childEnv.PATH = claudeChildPath(childEnv.PATH, claudePath);

    return childEnv;
  }

  function run(cmd, args, timeout = 10_000) {
    return new Promise((resolve) => {
      let cwd;

      try { cwd = makeClaudeDir(); } catch { return resolve(null); }

      execFile(cmd, args, { cwd, timeout, windowsHide: true, env: claudeEnv() }, (error, stdout) => {
        try { fs.rmSync(cwd, { recursive: true, force: true }); } catch {}

        resolve(error ? null : String(stdout));
      });
    });
  }

  async function findClaude() {
    if (claudePath) return claudePath;
    claudePath = findClaudeImpl({ platform, home, envPath: env.PATH });

    return claudePath;
  }

  // Checking Claude Code runs two short processes; reuse the answer for a little while.
  async function status(fresh = false) {
    if (!fresh && claudeStatusCache && now() - claudeStatusCache.at < 30_000) return claudeStatusCache.value;
    const exe = await findClaude();
    let value = { installed: false, loggedIn: false };

    if (exe) {
      const version = (await run(exe, ['--version']))?.trim().split(/\s/)[0] ?? '';
      let auth = null;

      try { auth = JSON.parse((await run(exe, ['auth', 'status'])) ?? 'null'); } catch {}

      value = {
        installed: true,
        version,
        loggedIn: !!auth?.loggedIn,
        subscription: auth?.authMethod === 'claude.ai',
        authMethod: auth?.authMethod ?? '',
      };
    }

    claudeStatusCache = { at: now(), value };

    return value;
  }

  async function recheck() {
    if (now() - lastRecheck < 2000) return status();
    lastRecheck = now();
    claudePath = undefined;

    return status(true);
  }

  /** Removes prompt folders left behind if Doko or Claude Code exited mid-answer. */
  function cleanStale() {
    try {
      for (const entry of fs.readdirSync(dir(), { withFileTypes: true })) {
        if (entry.isDirectory() && /^claude-[a-z0-9]{6}$/i.test(entry.name)) {
          fs.rmSync(path.join(dir(), entry.name), { recursive: true, force: true });
        }
      }
    } catch {}

    // Older versions left only system.txt in a per-run folder in the system temp directory.
    try {
      for (const entry of fs.readdirSync(tmpdir, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^folio-claude-[a-z0-9]{6}$/i.test(entry.name)) continue;
        const legacy = path.join(tmpdir, entry.name);

        try {
          if (process.getuid && fs.lstatSync(legacy).uid !== process.getuid()) continue;
          fs.rmSync(path.join(legacy, 'system.txt'), { force: true });
          fs.rmdirSync(legacy);
        } catch {}
      }
    } catch {}
  }

  async function ask({ model, document, messages }, emit, signal) {
    const exe = await findClaude();

    if (!exe) throw new Error("Claude Code isn't installed.");

    if (signal.aborted) return;
    const prompt = claudePrompt(document, messages);
    // Claude reads and answers from a private working folder with settings, MCP servers, slash commands and tools disabled.
    const cwd = makeClaudeDir();
    const cleanup = () => { try { fs.rmSync(cwd, { recursive: true, force: true }); } catch {} };
    const promptFile = path.join(cwd, 'system.txt');

    try {
      fs.writeFileSync(promptFile, prompt.system, { mode: 0o600 });
    } catch (error) {
      cleanup();
      throw error;
    }

    const args = [
      '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '',
      '--system-prompt-file', promptFile, '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
    ];

    if (model && CLAUDE_MODELS.has(model)) args.push('--model', model);

    return new Promise((resolve, reject) => {
      let child;

      try {
        child = spawn(exe, args, { cwd, env: claudeEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (error) {
        cleanup();

        return reject(error);
      }

      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill(); }, CLAUDE_TIMEOUT_MS);
      const abort = () => child.kill();
      signal.addEventListener('abort', abort, { once: true });
      // Decode each stream as a whole: a character of several bytes can arrive split across two chunks.
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      let buffer = '';
      let streamed = false;
      let result = null;
      let stderr = '';
      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        let nl;

        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);

          if (!line) continue;
          let event;

          try { event = JSON.parse(line); } catch { continue; }

          if (event.type === 'stream_event' && event.event?.delta?.type === 'text_delta') {
            streamed = true;
            emit(event.event.delta.text);
          } else if (event.type === 'result') {
            result = event;
          }
        }
      });
      child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
      child.stdin.on('error', () => {}); // the process may exit before reading everything
      child.on('error', (error) => { clearTimeout(timer); cleanup(); reject(error); });
      child.on('close', () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        cleanup();

        if (signal.aborted) return resolve();

        if (timedOut) return reject(new Error('Claude took too long to answer. Please try again.'));

        if (result && !result.is_error) {
          if (!streamed && result.result) emit(result.result);

          return resolve();
        }

        const message = String(result?.result || stderr || '');

        if (/log ?in|logged in|authenticat/i.test(message)) {
          return reject(new Error("Claude Code isn't signed in. Open a terminal, run `claude`, and sign in with your Claude account."));
        }

        if (/limit|usage/i.test(message)) {
          return reject(Object.assign(new Error("You've reached your Claude usage limit. " + message.split('\n')[0]), { code: 'usage_limit' }));
        }

        reject(new Error(message.split('\n')[0] || "Claude Code couldn't answer."));
      });
      child.stdin.end(prompt.input);
    });
  }

  return { status, recheck, cleanStale, ask };
}

module.exports = { createClaude };

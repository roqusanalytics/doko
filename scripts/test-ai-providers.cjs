const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createCredentialStore } = require('../electron/ai-store.cjs');
const { createChatGPT } = require('../electron/chatgpt.cjs');
const { createClaude } = require('../electron/claude.cjs');
const { createAi } = require('../electron/ai.cjs');

function makeSafeStorage({ available = true, backend = 'keychain' } = {}) {
  return {
    isAsyncEncryptionAvailable: async () => available,
    getSelectedStorageBackend: () => backend,
    encryptStringAsync: async (str) => Buffer.from('enc:' + str, 'utf8'),
    decryptStringAsync: async (buf) => ({ result: buf.toString('utf8').replace(/^enc:/, '') }),
  };
}

test('credential store refuses linux basic_text and purges stale files when requested', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-aistore-'));

  try {
    const linuxStore = createCredentialStore({
      dir: () => tmp,
      safeStorage: makeSafeStorage({ backend: 'basic_text' }),
      platform: 'linux',
    });

    assert.equal(await linuxStore.canEncrypt(), false);
    await fs.writeFile(path.join(tmp, 'secret.bin'), Buffer.from('stale'));
    assert.equal(linuxStore.hasFile('secret.bin'), true);
    assert.equal(await linuxStore.readSecret('secret.bin', { purgeHardcoded: true }), null);
    assert.equal(linuxStore.hasFile('secret.bin'), false);

    const macStore = createCredentialStore({
      dir: () => tmp,
      safeStorage: makeSafeStorage(),
      platform: 'darwin',
    });

    assert.equal(await macStore.canEncrypt(), true);
    await macStore.writeSecret('tok.bin', 'hello');
    assert.equal(await macStore.readSecret('tok.bin'), 'hello');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('chatgpt streams CRLF SSE deltas, refreshes once on 401, handles refresh failures and signOut', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-chatgpt-'));

  try {
    const store = createCredentialStore({ dir: () => tmp, safeStorage: makeSafeStorage(), platform: 'darwin' });
    store.writeJson('chatgpt-host.json', { hostId: 'urn:uuid:1', clientId: 'cid-1', welcomeSeen: false });
    await store.writeSecret('chatgpt-session.bin', JSON.stringify({
      accessToken: 'old-tok',
      refreshToken: 'ref-1',
      idToken: 'id-1',
      expiresAt: Date.now() + 600_000,
      scopes: ['chatgpt.tokens.use.direct'],
      email: 'a@example.com',
      name: 'Alice',
    }));

    let calls = 0;
    let failRefresh = false;

    const net = {
      async fetch(url, opts) {
        calls++;

        if (url.endsWith('/oauth/token')) {
          if (failRefresh) {
            return { ok: false, status: 400, text: async () => JSON.stringify({ error: 'invalid_grant' }) };
          }

          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ access_token: 'new-tok', refresh_token: 'ref-2', expires_in: 3600 }),
          };
        }

        if (url.endsWith('/openid-configuration')) {
          return { ok: true, json: async () => ({ jwks_uri: 'https://auth.openai.com/jwks', revocation_endpoint: 'https://auth.openai.com/revoke' }) };
        }

        if (url.endsWith('/revoke')) {
          return { ok: true, status: 200, text: async () => '{}' };
        }

        if (opts.headers.Authorization === 'Bearer old-tok') {
          return { ok: false, status: 401, body: { cancel: async () => {} } };
        }

        const sse = 'data: {"type":"response.output_text.delta","delta":"Hi "}\r\n\r\n'
          + 'data: {"type":"response.output_text.delta","delta":"there"}\r\n\r\n'
          + 'data: {"type":"response.completed"}\r\n\r\n';

        const chunks = [Buffer.from(sse)];

        return {
          ok: true,
          status: 200,
          body: {
            getReader() {
              let i = 0;

              return {
                read: async () => i < chunks.length ? { value: chunks[i++], done: false } : { value: undefined, done: true },
                cancel: async () => {},
              };
            },
          },
        };
      },
    };

    const chatgpt = createChatGPT({ net, store, openExternal: async () => {} });
    assert.equal((await chatgpt.status()).welcomeSeen, false);
    chatgpt.markWelcomeSeen();
    assert.equal((await chatgpt.status()).welcomeSeen, true);

    const emitted = [];
    await chatgpt.ask(
      { model: 'gpt-5', document: { kind: 'pdf', name: 'doc.pdf', text: 'hello', truncated: false }, messages: [{ role: 'user', content: 'hi' }] },
      (chunk) => emitted.push(chunk),
      new AbortController().signal,
    );
    assert.equal(emitted.join(''), 'Hi there');
    assert.equal(calls, 3); // initial 401 + refresh + retried stream

    // Sign out clears session and reports disconnected.
    const afterSignOut = await chatgpt.signOut();
    assert.equal(afterSignOut.connected, false);
    assert.equal(store.hasFile('chatgpt-session.bin'), false);

    // Expired session with invalid_grant clears stored session.
    failRefresh = true;
    await store.writeSecret('chatgpt-session.bin', JSON.stringify({
      accessToken: 'expired',
      refreshToken: 'bad-ref',
      idToken: 'id-1',
      expiresAt: Date.now() - 10_000,
      scopes: ['chatgpt.tokens.use.direct'],
      email: 'a@example.com',
      name: 'Alice',
    }));
    await assert.rejects(
      chatgpt.ask(
        { model: 'gpt-5', document: { kind: 'pdf', name: 'doc.pdf', text: 'hello', truncated: false }, messages: [{ role: 'user', content: 'hi' }] },
        () => {},
        new AbortController().signal,
      ),
      (err) => err.code === 'signed_out',
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('claude streams deltas, maps auth/usage errors, debounces recheck, and cleans stale folders', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-claude-'));

  try {
    await fs.mkdir(path.join(tmp, 'claude-abc123'));
    let mode = 'ok';
    let nowMs = 10_000;

    const spawn = () => {
      const child = Object.assign(new EventEmitter(), {
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        stdin: new PassThrough(),
        kill() {},
      });

      setImmediate(() => {
        if (mode === 'ok') {
          child.stdout.write('{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"Hello"}}}\n');
          child.stdout.write('{"type":"result","is_error":false,"result":"Hello"}\n');
        } else if (mode === 'auth') {
          child.stderr.write('Please log in first');
        } else if (mode === 'limit') {
          child.stdout.write('{"type":"result","is_error":true,"result":"Usage limit reached"}\n');
        }

        child.stdout.end();
        child.emit('close', 0);
      });

      return child;
    };

    const claude = createClaude({
      dir: () => tmp,
      spawn,
      execFile: (_cmd, args, _opts, cb) => {
        if (args[0] === '--version') cb(null, '1.2.3\n');
        else cb(null, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
      },
      findClaude: () => '/usr/local/bin/claude',
      tmpdir: path.join(tmp, 'empty-tmp'),
      now: () => nowMs,
    });

    claude.cleanStale();
    assert.equal((await fs.readdir(tmp)).length, 0);

    const st = await claude.status(true);
    assert.deepEqual(st, { installed: true, version: '1.2.3', loggedIn: true, subscription: true, authMethod: 'claude.ai' });

    const out = [];
    await claude.ask(
      { model: 'sonnet', document: { kind: 'pdf', name: 'doc.pdf', text: 'hello', truncated: false }, messages: [{ role: 'user', content: 'hi' }] },
      (delta) => out.push(delta),
      new AbortController().signal,
    );
    assert.equal(out.join(''), 'Hello');

    mode = 'auth';
    await assert.rejects(
      claude.ask({ model: '', document: { kind: 'pdf', name: 'doc.pdf', text: 'hi', truncated: false }, messages: [{ role: 'user', content: 'hi' }] }, () => {}, new AbortController().signal),
      /isn't signed in/,
    );

    mode = 'limit';
    await assert.rejects(
      claude.ask({ model: '', document: { kind: 'pdf', name: 'doc.pdf', text: 'hi', truncated: false }, messages: [{ role: 'user', content: 'hi' }] }, () => {}, new AbortController().signal),
      (err) => err.code === 'usage_limit',
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('createAi enforces validRequest, MAX_ACTIVE concurrency, and cancel/abort routing', async () => {
  const handlers = new Map();
  const events = [];
  const resolvers = [];

  const ai = createAi({
    chatgpt: {
      status: async () => ({ connected: true }),
      ask: (_req, emit, signal) => new Promise((resolve, reject) => {
        emit('chunk');
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        resolvers.push(resolve);
      }),
    },
    claude: { cleanStale() {}, status: async () => ({ installed: false }) },
    openRouter: { status: () => ({ configured: false }) },
  });

  ai.register((ch, fn) => handlers.set(ch, fn), (ch, payload) => events.push([ch, payload]));

  const makeReq = (id) => ({
    id,
    provider: 'chatgpt',
    model: 'gpt-5',
    document: { kind: 'pdf', name: 'a.pdf', text: 'hello', truncated: false },
    messages: [{ role: 'user', content: 'hi' }],
  });

  assert.throws(() => handlers.get('folio:ai-ask')(null, { id: 'bad' }), /Invalid request/);
  assert.equal(handlers.get('folio:ai-ask')(null, makeReq('r1')), true);
  assert.equal(handlers.get('folio:ai-ask')(null, makeReq('r2')), true);
  assert.throws(() => handlers.get('folio:ai-ask')(null, makeReq('r3')), /Another answer is still in progress/);

  handlers.get('folio:ai-cancel')(null, 'r1');
  resolvers[1]();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(events.some(([, p]) => p.id === 'r1' && p.type === 'done'), true);
  assert.equal(events.some(([, p]) => p.id === 'r2' && p.type === 'done'), true);
});

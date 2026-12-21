// Ask-AI providers, run in the main process so credentials never reach the page.
const path = require('node:path');
const { createCredentialStore } = require('./ai-store.cjs');
const { createChatGPT } = require('./chatgpt.cjs');
const { createClaude } = require('./claude.cjs');
const { createOpenRouter } = require('./openrouter.cjs');

const MAX_CHARS = 1_500_000;
const MAX_ACTIVE = 2;

function validRequest(req) {
  return req && typeof req.id === 'string' && req.id.length < 100 && ['chatgpt', 'claude', 'openrouter'].includes(req.provider)
    && typeof req.model === 'string' && req.model.length <= (req.provider === 'openrouter' ? 256 : 99)
    && ['pdf', 'canvasDocument', 'markdown'].includes(req.document?.kind) && typeof req.document.name === 'string' && typeof req.document.text === 'string' && typeof req.document.truncated === 'boolean'
    && (req.document.kind !== 'canvasDocument' || req.document.text.length <= 12_000)
    && (req.document.kind !== 'markdown' || req.document.text.length <= 400_000)
    && Array.isArray(req.messages) && req.messages.length > 0 && req.messages.length < 200
    && req.messages.every((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
      && (m.context === undefined || (m.role === 'user' && typeof m.context?.text === 'string'
        && (req.document.kind === 'markdown' ? m.context.page === undefined && m.context.text.length <= 12_000
          : req.document.kind === 'pdf' && Number.isSafeInteger(m.context.page) && m.context.page >= 1))))
    && req.document.name.length + req.document.text.length + req.messages.reduce((n, m) => n + m.content.length + (m.context?.text.length ?? 0), 0) < MAX_CHARS;
}

function createAi({ chatgpt, claude, openRouter }) {
  const active = new Map();

  function register(handle, send) {
    claude.cleanStale();
    handle('folio:ai-status', async () => ({ chatgpt: await chatgpt.status(), claude: await claude.status(), openrouter: openRouter.status() }));
    handle('folio:ai-router-key', async (_event, action, key) => {
      try {
        if (action === 'save') await openRouter.save(key);
        else if (action === 'remove') await openRouter.remove();
        else if (action === 'check') await openRouter.check();
        else throw new Error('Unknown key action.');

        return { ok: true, configured: openRouter.status().configured };
      } catch (error) {
        return { ok: false, error: error.message };
      }
    });
    handle('folio:ai-router-models', async () => {
      try {
        return { ok: true, models: await openRouter.models() };
      } catch {
        return { ok: false, error: "Couldn't load OpenRouter models. Check your key and connection, or enter a model ID." };
      }
    });
    handle('folio:ai-chatgpt-signin', async () => {
      try {
        return { ok: true, status: await chatgpt.signIn() };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    });
    handle('folio:ai-chatgpt-signout', () => chatgpt.signOut());
    handle('folio:ai-chatgpt-welcome-seen', () => chatgpt.markWelcomeSeen());
    handle('folio:ai-chatgpt-models', async () => {
      try {
        return { ok: true, models: await chatgpt.models() };
      } catch (e) {
        return { ok: false, error: e.message, code: e.code };
      }
    });
    handle('folio:ai-claude-recheck', () => claude.recheck());
    handle('folio:ai-ask', (_event, req) => {
      if (!validRequest(req) || active.has(req.id)) throw new Error('Invalid request');

      if (active.size >= MAX_ACTIVE) throw new Error('Another answer is still in progress.');
      const controller = new AbortController();
      active.set(req.id, controller);
      const emit = (text) => send('folio:ai-event', { id: req.id, type: 'delta', text });
      const ask = { chatgpt: chatgpt.ask, claude: claude.ask, openrouter: openRouter.ask }[req.provider];
      const { kind, name, text, truncated } = req.document;

      const messages = req.messages.map(({ role, content, context }) => {
        if (!context) return { role, content };
        const quoted = { text: context.text };

        if (kind === 'pdf') quoted.page = context.page;

        return { role, content, context: quoted };
      });

      const document = kind === 'pdf' ? { name, text, truncated } : { kind, name, text, truncated };

      Promise.resolve(ask({ model: req.model, document, messages }, emit, controller.signal))
        .then(() => send('folio:ai-event', { id: req.id, type: 'done' }))
        .catch((e) => send('folio:ai-event', controller.signal.aborted
          ? { id: req.id, type: 'done' }
          : { id: req.id, type: 'error', message: e.message || 'Something went wrong.', code: e.code ?? '', link: e.link ?? '' }))
        .finally(() => active.delete(req.id));

      return true;
    });
    handle('folio:ai-cancel', (_event, id) => {
      active.get(id)?.abort();

      return true;
    });
  }

  return { register };
}

function register(handle, send) {
  const { app, net, safeStorage, shell } = require('electron');
  const dir = () => path.join(app.getPath('userData'), 'ai');
  const store = createCredentialStore({ dir, safeStorage });

  return createAi({
    chatgpt: createChatGPT({ net, store, openExternal: (url) => shell.openExternal(url) }),
    claude: createClaude({ dir }),
    openRouter: createOpenRouter({ net, store }),
  }).register(handle, send);
}

module.exports = { createAi, register, validRequest };

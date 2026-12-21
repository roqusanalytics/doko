const crypto = require('node:crypto');
const http = require('node:http');
const { chatRequest } = require('./ai-prompt.cjs');
const { readSse } = require('./sse.cjs');

const AUTH_ISSUER = 'https://auth.openai.com';
const AUTHORIZE_URL = 'https://auth.openai.com/api/accounts/authorize';
const TOKEN_URL = 'https://auth.openai.com/api/accounts/oauth/token';
const API = 'https://api.openai.com/v1';
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const USAGE_URL = 'https://chatgpt.com/settings/usage';

const REFRESH_FAILURES = new Set([
  'invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired',
  'refresh_token_invalidated', 'refresh_token_reused',
]);

const AUTH_TIMEOUT_MS = 30_000;
const RESPONSE_STALL_MS = 60_000;
const RESPONSE_TIMEOUT_MS = 300_000;
const MAX_SSE_BUFFER_BYTES = 2_000_000;

const CALLBACK_PAGE = `<!doctype html><meta charset="utf-8"><title>Doko</title>
<body style="font:16px system-ui;display:grid;place-items:center;height:90vh;color:#222">
<p>You can close this tab and return to Doko.</p></body>`;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const timeoutError = (message) => Object.assign(new Error(message), { code: 'timeout' });

// Waiters cancel independently; a shared token rotation must finish for the remaining callers.
function waitForAbort(promise, signal) {
  if (!signal) return promise;

  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);

    if (signal.aborted) {
      promise.catch(() => {});
      abort();

      return;
    }

    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function usageError(code, status) {
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
    return Object.assign(new Error("You've reached a ChatGPT usage limit."), { code: 'usage_limit', link: USAGE_URL });
  }

  if (code === 'subscription_sharing_usage_unavailable' || status === 503) {
    return new Error('ChatGPT is temporarily unavailable. Please try again in a moment.');
  }

  if (code === 'subscription_sharing_invalid_user' || status === 401) {
    return Object.assign(new Error("ChatGPT couldn't confirm your plan. Continue with ChatGPT to reconnect."), { code: 'signed_out' });
  }

  return new Error(`ChatGPT couldn't answer${status ? ` (${status})` : ''}. Please try again.`);
}

function createChatGPT({
  net,
  store,
  openExternal,
  createServer = http.createServer,
  now = Date.now,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
}) {
  let session = null; // { accessToken, refreshToken, idToken, expiresAt, scopes, email, name }
  let openIdConfig = null;
  let signInInProgress = null;
  let signInPage = null;
  let refreshing = null;

  function loadHost() {
    const host = store.readJson('chatgpt-host.json');

    if (host && typeof host.hostId === 'string') return host;

    const fresh = { hostId: `urn:uuid:${crypto.randomUUID()}`, clientId: null, welcomeSeen: false };
    store.writeJson('chatgpt-host.json', fresh);

    return fresh;
  }

  function saveHost(host) {
    store.writeJson('chatgpt-host.json', host);
  }

  async function loadSession() {
    if (session) return session;

    try {
      const raw = await store.readSecret('chatgpt-session.bin', { purgeHardcoded: true });
      session = raw ? JSON.parse(raw) : null;
    } catch {
      session = null;
    }

    return session;
  }

  async function saveSession(next) {
    session = next;

    if (!next) {
      store.removeFile('chatgpt-session.bin');

      return;
    }

    // Without OS encryption, keep the session in memory only (sign in again next launch).
    if (await store.canEncrypt()) await store.writeSecret('chatgpt-session.bin', JSON.stringify(next));
  }

  async function postForm(url, params) {
    const controller = new AbortController();
    const timer = setTimeoutFn(() => controller.abort(timeoutError('OpenAI sign-in timed out. Please try again.')), AUTH_TIMEOUT_MS);

    try {
      const response = await waitForAbort(net.fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams(params).toString(),
      }), controller.signal);

      const text = await waitForAbort(response.text(), controller.signal);
      let json = null;

      try { json = JSON.parse(text); } catch {}

      return { ok: response.ok, status: response.status, json, text };
    } finally {
      clearTimeoutFn(timer);
    }
  }

  async function getOpenIdConfig() {
    if (openIdConfig) return openIdConfig;
    const response = await net.fetch(`${AUTH_ISSUER}/.well-known/openid-configuration`, { redirect: 'error' });

    if (!response.ok) throw new Error("Couldn't reach OpenAI's sign-in service.");
    const config = await response.json();
    const endpoints = [config.jwks_uri];

    if (config.revocation_endpoint != null) endpoints.push(config.revocation_endpoint);

    for (const value of endpoints) {
      const url = new URL(value);

      if (url.protocol !== 'https:' || url.origin !== AUTH_ISSUER || url.username || url.password) {
        throw new Error('Unexpected sign-in configuration.');
      }
    }

    openIdConfig = config;

    return openIdConfig;
  }

  /** Verifies the ID token's RS256 signature and claims; returns its payload. */
  async function verifyIdToken(idToken, clientId, nonce) {
    const parts = String(idToken).split('.');

    if (parts.length !== 3) throw new Error('Unexpected sign-in token.');
    const [h, p, sig] = parts;
    const header = JSON.parse(Buffer.from(h, 'base64url').toString());
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    const config = await getOpenIdConfig();
    const jwks = await (await net.fetch(config.jwks_uri, { redirect: 'error' })).json();
    const jwk = jwks.keys?.find((k) => k.kid === header.kid);

    if (!jwk || header.alg !== 'RS256') throw new Error('Unexpected sign-in token.');

    const valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${h}.${p}`),
      crypto.createPublicKey({ key: jwk, format: 'jwk' }),
      Buffer.from(sig, 'base64url'),
    );

    const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const authorizedParty = audience.length > 1 ? payload.azp === clientId : payload.azp === undefined || payload.azp === clientId;

    if (!valid || payload.iss !== AUTH_ISSUER || !audience.includes(clientId) || !authorizedParty || payload.nonce !== nonce
      || !Number.isFinite(payload.exp) || payload.exp * 1000 < now()) {
      throw new Error("The sign-in response couldn't be verified. Please try again.");
    }

    return payload;
  }

  async function status() {
    const current = await loadSession();
    const host = loadHost();

    return {
      connected: !!current,
      email: current?.email ?? '',
      name: current?.name ?? '',
      welcomeSeen: !!host.welcomeSeen,
      encrypted: await store.canEncrypt(),
    };
  }

  async function signIn() {
    if (signInInProgress) {
      // Asked again while waiting: the browser tab was probably closed. Without this, nothing could reopen it
      // until the wait timed out.
      if (signInPage) void openExternal(signInPage).catch(() => {});

      return signInInProgress;
    }

    signInInProgress = (async () => {
      const host = loadHost();
      const verifier = b64url(crypto.randomBytes(32));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const state = b64url(crypto.randomBytes(24));
      const nonce = b64url(crypto.randomBytes(24));

      // Loopback redirect on 127.0.0.1; only the port may differ between sign-ins.
      const server = createServer();

      const callback = new Promise((resolve, reject) => {
        server.on('request', (req, res) => {
          try {
            const url = new URL(req.url, 'http://127.0.0.1');

            // Only a response carrying this attempt's state counts; anything else is ignored, so stray
            // requests from other local software or web pages can't end the sign-in.
            if (url.pathname !== '/auth/callback' || url.searchParams.get('state') !== state) {
              res.writeHead(404).end();

              return;
            }

            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(CALLBACK_PAGE);

            if (url.searchParams.get('error')) {
              return reject(new Error(url.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'ChatGPT sign-in failed.'));
            }

            resolve(url.searchParams);
          } catch {
            // A malformed request line shouldn't be able to take the app down.
            res.writeHead(400).end();
          }
        });
      });

      callback.catch(() => {}); // handled by the race below; avoids an early unhandled rejection
      let waitTimer;

      try {
        let listenTimer;
        await new Promise((resolve, reject) => {
          let fellBack = false;
          server.on('error', (error) => {
            // Port 1455 is the documented default; any free loopback port also works.
            if (!fellBack && error.code === 'EADDRINUSE') { fellBack = true; server.listen(0, '127.0.0.1', resolve); }
            else reject(new Error("Couldn't start sign-in."));
          });
          server.listen(1455, '127.0.0.1', resolve);
          listenTimer = setTimeout(() => reject(new Error("Couldn't start sign-in.")), 5000);
        }).finally(() => clearTimeout(listenTimer));
        const redirectUri = `http://127.0.0.1:${server.address().port}/auth/callback`;

        const timeout = new Promise((_, reject) => {
          waitTimer = setTimeout(() => reject(new Error('Sign-in timed out. Please try again.')), 5 * 60_000);
        });

        timeout.catch(() => {});

        const params = {
          response_type: 'code',
          client_id: host.clientId || 'dynamic_agent_client',
          redirect_uri: redirectUri,
          scope: SCOPES,
          resource: API,
          state,
          nonce,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          ext_agent_host_id: host.hostId,
        };

        if (!host.clientId) params.agent_name_hint = 'Doko';
        signInPage = `${AUTHORIZE_URL}?${new URLSearchParams(params)}`;
        await openExternal(signInPage);

        const query = await Promise.race([callback, timeout]);
        signInPage = null; // answered: the page has done its job
        const clientId = host.clientId || query.get('client_id');

        if (!clientId) throw new Error("ChatGPT didn't finish registering Doko. Please try again.");

        // Keep the issued client ID for every later sign-in on this computer, even if the rest fails.
        if (!host.clientId) saveHost({ ...host, clientId });

        const exchange = await postForm(TOKEN_URL, {
          grant_type: 'authorization_code',
          client_id: clientId,
          code: query.get('code'),
          code_verifier: verifier,
          redirect_uri: redirectUri,
          resource: API,
        });

        if (!exchange.ok || !exchange.json?.access_token) throw new Error('ChatGPT sign-in failed. Please try again.');
        const tokens = exchange.json;
        const claims = await verifyIdToken(tokens.id_token, clientId, nonce);
        const scopes = String(tokens.scope || query.get('scope') || '').split(/[\s+]+/);

        if (!scopes.includes('chatgpt.tokens.use.direct')) {
          throw new Error("ChatGPT plan usage wasn't granted. Sign in again and allow Doko to use your plan.");
        }

        await saveSession({
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          idToken: tokens.id_token,
          expiresAt: now() + (tokens.expires_in ?? 3600) * 1000,
          scopes,
          email: claims.email ?? '',
          name: claims.name ?? '',
        });

        return await status();
      } finally {
        clearTimeout(waitTimer);
        server.close();
      }
    })();

    try {
      return await signInInProgress;
    } finally {
      signInInProgress = null;
      signInPage = null;
    }
  }

  async function accessToken(force = false, signal) {
    signal?.throwIfAborted();
    const current = await waitForAbort(loadSession(), signal);

    if (!current) throw Object.assign(new Error('Continue with ChatGPT to use your plan in Doko.'), { code: 'signed_out' });

    if (!force && current.expiresAt - 60_000 > now()) return current.accessToken;
    // Refresh tokens rotate: never run two refreshes at once.
    refreshing ??= (async () => {
      const { clientId } = loadHost();

      const result = await postForm(TOKEN_URL, {
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: current.refreshToken,
        resource: API,
      });

      if (!result.ok) {
        const code = result.json?.error;

        if (REFRESH_FAILURES.has(code)) {
          await saveSession(null);
          throw Object.assign(new Error('Your ChatGPT sign-in has ended. Continue with ChatGPT to reconnect.'), { code: 'signed_out' });
        }

        throw new Error("Couldn't refresh your ChatGPT sign-in. Check your connection and try again.");
      }

      const t = result.json;

      // Signed out while this refresh was in flight: don't bring the session back.
      if (!session || session.refreshToken !== current.refreshToken) {
        throw Object.assign(new Error('Continue with ChatGPT to use your plan in Doko.'), { code: 'signed_out' });
      }

      await saveSession({
        ...current,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? current.refreshToken,
        idToken: t.id_token ?? current.idToken,
        expiresAt: now() + (t.expires_in ?? 3600) * 1000,
      });

      return session.accessToken;
    })().finally(() => { refreshing = null; });

    return waitForAbort(refreshing, signal);
  }

  async function signOut() {
    // Let an in-flight refresh finish first, so the newest refresh token is the one revoked.
    await refreshing?.catch(() => {});
    const current = await loadSession();
    await saveSession(null);

    if (!current?.refreshToken) return status();

    try {
      const { revocation_endpoint } = await getOpenIdConfig();

      if (revocation_endpoint) {
        await postForm(revocation_endpoint, {
          token: current.refreshToken,
          token_type_hint: 'refresh_token',
          client_id: loadHost().clientId,
        });
      }
    } catch {
      /* tokens are already cleared locally; the person can also disconnect Doko in ChatGPT settings */
    }

    return status();
  }

  async function models() {
    const token = await accessToken();
    const response = await net.fetch(`${API}/models`, { headers: { Authorization: `Bearer ${token}` } });

    if (!response.ok) throw new Error(`Couldn't load ChatGPT models (${response.status}).`);
    const json = await response.json();
    const list = Array.isArray(json.models) ? json.models : Array.isArray(json.data) ? json.data : [];

    return list.filter((m) => m.visibility === undefined || m.visibility === 'list')
      .map((m) => ({ id: m.slug ?? m.id, name: m.display_name ?? m.slug ?? m.id }))
      .filter((m) => typeof m.id === 'string');
  }

  async function ask({ model, document, messages }, emit, signal) {
    const controller = new AbortController();
    signal = AbortSignal.any([signal, controller.signal]);
    const timeout = () => controller.abort(timeoutError('ChatGPT took too long to respond. Please try again.'));
    const deadline = setTimeoutFn(timeout, RESPONSE_TIMEOUT_MS);
    let stall;

    const waiting = (promise) => {
      clearTimeoutFn(stall);
      stall = setTimeoutFn(timeout, RESPONSE_STALL_MS);

      return waitForAbort(promise, signal);
    };

    try {
      const body = JSON.stringify(chatRequest(model, document, messages));

      const send = (token) => {
        signal.throwIfAborted();

        return net.fetch(`${API}/responses`, {
          method: 'POST',
          signal,
          body,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        });
      };

      let response = await waiting(send(await accessToken(false, signal)));

      if (response.status === 401) {
        void response.body?.cancel().catch(() => {});
        response = await waiting(send(await accessToken(true, signal)));
      }

      if (!response.ok) {
        let code = '';

        try {
          const j = await waiting(response.json());
          code = j.error?.code ?? j.code ?? '';
        } catch {
          signal.throwIfAborted();
        }

        throw usageError(code, response.status);
      }

      let completed = false;

      await readSse(
        response.body,
        (data) => {
          if (data === '[DONE]') return false;
          let event;

          try { event = JSON.parse(data); } catch { return false; }

          if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') emit(event.delta);
          else if (event.type === 'response.completed') {
            completed = true;

            return true;
          } else if (event.type === 'response.failed' || event.type === 'error') {
            throw usageError(event.response?.error?.code ?? event.error?.code ?? event.code ?? '', 0);
          } else if (event.type === 'response.incomplete') {
            throw new Error('The answer was cut short. Try a shorter question or a smaller selection.');
          }

          return false;
        },
        { maxBytes: MAX_SSE_BUFFER_BYTES, wait: waiting, onOversize: 'ChatGPT sent an oversized response.' },
      );

      if (!completed) throw new Error('The connection to ChatGPT ended early. Please try again.');
    } finally {
      clearTimeoutFn(deadline);
      clearTimeoutFn(stall);
    }
  }

  return {
    status,
    signIn,
    signOut,
    models,
    markWelcomeSeen() {
      saveHost({ ...loadHost(), welcomeSeen: true });

      return true;
    },
    ask,
  };
}

module.exports = { createChatGPT };

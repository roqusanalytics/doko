const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createCloseCoordinator } = require('../electron/close-coordinator.cjs');
const { createUpdater } = require('../electron/updater.cjs');
const { createUrlImporter, pdfNameFromResponse } = require('../electron/url-import.cjs');
const { withIsolatedSession } = require('../electron/isolated-session.cjs');
const { snapshotFile, commitFile } = require('../electron/save-metadata.cjs');
const { createWindowState } = require('../electron/window-state.cjs');
const { createLinkOpener } = require('../electron/link-opener.cjs');
const { readSse } = require('../electron/sse.cjs');

test('close coordinator approves close, upgrades concurrent actions, catches onApproved throws, and handles timeout', async () => {
  const sent = [];
  const approved = [];
  const failures = [];
  const win = { isDestroyed: () => false, webContents: { isCrashed: () => false } };

  const coord = createCloseCoordinator({
    getWindow: () => win,
    send: (_target, channel, ...args) => sent.push([channel, ...args]),
    confirmCrashedClose: async () => false,
    notifySaveFailed: (_target, reason) => failures.push(reason),
    onApproved: (action) => approved.push(action),
    timeoutMs: 30,
  });

  const first = coord.requestClose('close');
  await coord.requestClose('quit');
  await coord.requestClose('update');
  const [[channel, id]] = sent;
  assert.equal(channel, 'folio:prepare-close');
  assert.equal(coord.resolvePrepared('wrong-id', 'ready'), false);
  assert.equal(coord.resolvePrepared(id, 'ready'), true);
  await first;
  assert.equal(coord.isApproved(), true);
  assert.deepEqual(approved, ['update']);

  assert.equal(coord.abortUpdateClose(), true);
  assert.equal(coord.isApproved(), false);
  assert.equal(sent.at(-1)[0], 'folio:close-cancelled');

  // Timeout notifies save failure and leaves window unapproved.
  await coord.requestClose('close');
  assert.equal(coord.isApproved(), false);
  assert.deepEqual(failures, ['timeout']);

  // Throwing onApproved automatically rolls back approval and notifies renderer.
  const failing = createCloseCoordinator({
    getWindow: () => win,
    send: (_target, ch, ...args) => sent.push([ch, ...args]),
    confirmCrashedClose: async () => false,
    notifySaveFailed: () => {},
    onApproved: () => { throw new Error('restart failed'); },
  });

  const p = failing.requestClose('update');
  const reqId = sent.at(-1)[1];
  failing.resolvePrepared(reqId, 'ready');
  await p;
  assert.equal(failing.isApproved(), false);
  assert.equal(sent.at(-1)[0], 'folio:close-cancelled');
});

test('close coordinator prompts when renderer is crashed', async () => {
  const approved = [];
  const win = { isDestroyed: () => false, webContents: { isCrashed: () => true } };

  const coord = createCloseCoordinator({
    getWindow: () => win,
    send: () => {},
    confirmCrashedClose: async () => true,
    notifySaveFailed: () => {},
    onApproved: (action) => approved.push(action),
  });

  await coord.requestClose('close');
  assert.equal(coord.isApproved(), true);
  assert.deepEqual(approved, ['close']);
});

test('updater tracks install kinds, notify-only macOS, and errors', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-updater-'));

  try {
    const emitter = new EventEmitter();
    let downloadCalls = 0;

    const autoUpdater = Object.assign(emitter, {
      checkForUpdates: async () => ({
        isUpdateAvailable: true,
        updateInfo: { version: '2.0.0', releaseNotes: 'Bug fixes' },
        cancellationToken: { cancelled: false, cancel() { this.cancelled = true; } },
      }),
      downloadUpdate: async () => { downloadCalls++; },
      quitAndInstall: () => {},
    });

    const app = {
      isPackaged: true,
      getVersion: () => '1.0.0',
      getPath: (name) => name === 'userData' ? tmp : '/Applications/Doko.app/Contents/MacOS/Doko',
    };

    let errorNotified = 0;

    const macUpdater = createUpdater({
      autoUpdater,
      app,
      env: {},
      platform: 'darwin',
      macSigned: false,
      onUpdateError: () => errorNotified++,
      setIntervalFn: () => {},
    });

    assert.deepEqual(macUpdater.getInstallInfo(), {
      version: '1.0.0',
      mode: 'installed',
      location: path.resolve('/Applications'),
      platform: 'darwin',
      notifyOnly: true,
    });
    macUpdater.setup();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(downloadCalls, 0);
    assert.equal(macUpdater.getStatus().state, 'available');

    const debUpdater = createUpdater({
      autoUpdater: new EventEmitter(),
      app,
      env: {},
      platform: 'linux',
      setIntervalFn: () => {},
    });

    debUpdater.setup();
    assert.deepEqual(debUpdater.getStatus(), { state: 'unsupported', message: 'system' });

    emitter.emit('error', new Error('Network down\nstack'));
    assert.equal(errorNotified, 1);
    assert.deepEqual(macUpdater.getStatus(), { state: 'error', message: 'Network down' });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('url importer validates URLs, handles PDF download, HTML fallback, redirects, and oversize', async () => {
  assert.equal(pdfNameFromResponse(new URL('https://example.com/files/report%201.pdf'), ''), 'report 1.pdf');
  assert.equal(pdfNameFromResponse(new URL('https://example.com/x'), 'attachment; filename="Quarterly.pdf"'), 'Quarterly.pdf');

  const fakeSession = {
    defaultSession: {},
    fromPartition: () => ({
      setPermissionRequestHandler() {},
      setPermissionCheckHandler() {},
      on() {},
      clearStorageData: async () => {},
    }),
  };

  let mode = 'pdf';
  const captured = [];

  const net = {
    request() {
      const req = Object.assign(new EventEmitter(), {
        setHeader() {},
        followRedirect() {},
        abort() {},
        end() {
          setImmediate(() => {
            if (mode === 'redirect-loop') {
              for (let i = 0; i < 12; i++) req.emit('redirect', 302, 'GET', 'https://example.com/next');

              return;
            }

            if (mode === 'bad-redirect') {
              req.emit('redirect', 302, 'GET', 'file:///etc/passwd');

              return;
            }

            const res = Object.assign(new EventEmitter(), {
              statusCode: 200,
              statusMessage: 'OK',
              headers: mode === 'html'
                ? { 'content-type': 'text/html' }
                : { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="doc.pdf"' },
            });

            req.emit('response', res);

            if (mode === 'pdf') {
              res.emit('data', Buffer.from('%PDF-1.7 body'));
              res.emit('end');
            } else if (mode === 'oversize') {
              res.emit('data', Buffer.alloc(2048, 0x25));
            }
          });
        },
      });

      return req;
    },
  };

  const importer = createUrlImporter({
    resolveDestination: async (url) => ({
      local: url.hostname === '127.0.0.1',
      addresses: ['127.0.0.1'],
      origin: url.origin,
    }),
    confirmLocalAddress: async () => false,
    captureWebpage: async (url) => {
      captured.push(url);

      return { name: 'page.pdf', data: Buffer.from('%PDF-web') };
    },
    session: fakeSession,
    net,
    guardSession: async () => ({ close() {}, refusedLocal: () => false }),
    app: {},
    maxBytes: 1024,
  });

  assert.deepEqual(await importer.fetchUrl('not a url', '1'), { error: "That isn't a valid web address." });
  assert.deepEqual(await importer.fetchUrl('file:///etc/passwd', '2'), { error: 'Only http:// and https:// links can be opened.' });
  assert.deepEqual(await importer.fetchUrl('http://127.0.0.1/a.pdf', '3'), { cancelled: true });

  mode = 'pdf';
  const pdfResult = await importer.fetchUrl('https://example.com/a.pdf', '4');
  assert.equal(pdfResult.name, 'doc.pdf');
  assert.equal(pdfResult.data.toString(), '%PDF-1.7 body');

  mode = 'html';
  const webResult = await importer.fetchUrl('https://example.com/page', '5');
  assert.equal(webResult.name, 'page.pdf');
  assert.deepEqual(captured, ['https://example.com/page']);

  mode = 'redirect-loop';
  assert.deepEqual(await importer.fetchUrl('https://example.com/loop', '6'), { error: 'That link redirects too many times.' });

  mode = 'bad-redirect';
  assert.deepEqual(await importer.fetchUrl('https://example.com/bad', '7'), { error: "That link redirects somewhere Doko can't open." });

  mode = 'oversize';
  assert.deepEqual(await importer.fetchUrl('https://example.com/big', '8'), { error: 'That PDF is larger than 300 MB.' });
});

test('withIsolatedSession locks down permissions/downloads and clears storage on throw', async () => {
  let cleared = false;
  let permAllowed = null;
  let checkAllowed = null;
  let downloadPrevented = false;

  const fakeSession = {
    fromPartition(name) {
      assert.match(name, /^folio-test-/);

      return {
        setPermissionRequestHandler(fn) { fn(null, 'media', (ok) => { permAllowed = ok; }); },
        setPermissionCheckHandler(fn) { checkAllowed = fn(); },
        on(event, fn) { if (event === 'will-download') fn({ preventDefault() { downloadPrevented = true; } }); },
        clearStorageData: async () => { cleared = true; },
      };
    },
  };

  await assert.rejects(
    withIsolatedSession(fakeSession, 'folio-test', async () => { throw new Error('boom'); }),
    /boom/,
  );
  assert.equal(permAllowed, false);
  assert.equal(checkAllowed, false);
  assert.equal(downloadPrevented, true);
  assert.equal(cleared, true);
});

test('commitFile and snapshotFile handle create, overwrite, and external conflict', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-commit-'));
  const file = path.join(tmp, 'note.txt');

  try {
    const first = await commitFile(file, Buffer.from('hello'), { isNew: true });
    assert.equal((await fs.readFile(file, 'utf8')), 'hello');
    const snap = await snapshotFile(file);
    assert.equal(snap.digest, first.source.digest);

    const second = await commitFile(file, Buffer.from('world'), {
      expectedSource: first.source,
      previousDirectory: first.directory,
      isNew: false,
    });

    assert.equal((await fs.readFile(file, 'utf8')), 'world');

    await fs.writeFile(file, 'external edit');
    await assert.rejects(
      commitFile(file, Buffer.from('stale'), {
        expectedSource: second.source,
        previousDirectory: second.directory,
        isNew: false,
      }),
      (err) => err.conflict === true,
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('window state clamps off-screen bounds and persists on saveNow', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'doko-winstate-'));
  const statePath = path.join(tmp, 'window-state.json');

  try {
    await fs.writeFile(statePath, JSON.stringify({ bounds: { x: 5000, y: -200, width: 2000, height: 1200 }, maximized: true }));

    const ws = createWindowState({
      statePath,
      getDisplayWorkArea: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    });

    assert.deepEqual(ws.load(), {
      bounds: { x: 0, y: 0, width: 1440, height: 900 },
      maximized: true,
    });

    const win = Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      isMinimized: () => false,
      isFullScreen: () => false,
      isMaximized: () => false,
      getNormalBounds: () => ({ x: 10, y: 20, width: 800, height: 600 }),
    });

    const tracked = ws.attach(win);
    tracked.saveNow();
    tracked.dispose();
    assert.deepEqual(JSON.parse(await fs.readFile(statePath, 'utf8')), {
      bounds: { x: 10, y: 20, width: 800, height: 600 },
      maximized: false,
    });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('link opener enforces protocols, bypasses trusted URLs, and prevents concurrent prompts', async () => {
  const opened = [];
  let confirmCalls = 0;
  let resolveConfirm;

  const opener = createLinkOpener({
    confirm: () => new Promise((r) => { confirmCalls++; resolveConfirm = r; }),
    openExternal: async (href) => { opened.push(href); },
  });

  assert.equal(await opener.open('javascript:alert(1)'), false);
  assert.equal(await opener.open('https://chatgpt.com/settings/usage'), true);
  assert.equal(confirmCalls, 0);
  assert.deepEqual(opened, ['https://chatgpt.com/settings/usage']);

  const first = opener.open('https://example.com/a');
  const second = await opener.open('https://example.com/b');
  assert.equal(second, false);
  assert.equal(confirmCalls, 1);
  resolveConfirm(true);
  assert.equal(await first, true);
  assert.deepEqual(opened, ['https://chatgpt.com/settings/usage', 'https://example.com/a']);
});

test('readSse flushes trailing buffer on stream end and rejects oversized payloads', async () => {
  const makeBody = (chunks) => ({
    getReader() {
      let i = 0;

      return {
        read: async () => i < chunks.length ? { value: Buffer.from(chunks[i++]), done: false } : { value: undefined, done: true },
        cancel: async () => {},
        releaseLock() {},
      };
    },
  });

  const received = [];
  await readSse(makeBody(['data: one\n\ndata: two']), (d) => { received.push(d); });
  assert.deepEqual(received, ['one', 'two']);

  await assert.rejects(
    readSse(makeBody(['x'.repeat(200)]), () => {}, { maxBytes: 50, onOversize: 'too big' }),
    /too big/,
  );
});

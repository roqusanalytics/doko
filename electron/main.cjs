// Doko desktop shell: one window, PDFs (and Word documents, converted) opened from Explorer / "Open with",
// files served over app://.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, screen, session, Menu, nativeTheme } = require("electron");
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { autoUpdater } = require("electron-updater");
const ai = require("./ai.cjs");
const { captureWebpage } = require("./webpage.cjs");
const { guardSession, resolveDestination } = require("./network.cjs");
const { csp } = require("./csp.cjs");
const { openWord, openWorkbook } = require("./convert.cjs");
const { registerPrinting } = require("./printing.cjs");
const { registerScreenshots } = require("./screenshot.cjs");
const { MAX_DOCUMENT_BYTES, checkDiskPath, readRegular } = require("./document-files.cjs");
const { createContentFiles } = require("./content-files.cjs");
const { WORD_FILE, XLSX_FILE, OPEN_FILE_TYPES, isOpenableFile, isContentFile, openDialogFilters } = require("./file-formats.cjs");

const { createSaveFiles } = require("./save-files.cjs");
const { fileMenuTemplate } = require("./file-menu.cjs");
const { createCloseCoordinator } = require("./close-coordinator.cjs");
const { createUpdater } = require("./updater.cjs");
const { createUrlImporter } = require("./url-import.cjs");
const { createWindowState } = require("./window-state.cjs");
const { createLinkOpener, shortUrl } = require("./link-opener.cjs");

const LOCAL_COPY = require("../package.json").folioLocal === true;

if (LOCAL_COPY) {
  // Electron derives the OS credential-store key from this internal name.
  app.setName("Folio Local");
  // Keep the existing fork profile, including Chromium storage and saved credentials.
  app.setPath("userData", path.join(app.getPath("appData"), "Folio Local"));
}

const contentFiles = createContentFiles({
  confirmTrash: async name => (await dialog.showMessageBox(win, { type: "warning", title: "Move to Trash",
    message: `Move “${name}” to Trash?`, detail: "You can restore it from your system Trash.",
    buttons: ["Cancel", "Move to Trash"], defaultId: 0, cancelId: 0 })).response === 1,
  requestTrashAccess: process.platform === "darwin" ? async file => {
    const result = await dialog.showOpenDialog(win, { title: "Allow access to move this image",
      message: `macOS denied access. Select “${path.basename(file)}” to retry moving it to Trash.`,
      buttonLabel: "Allow and Move to Trash", defaultPath: file, properties: ["openFile"] });

    return result.canceled ? null : result.filePaths[0];
  } : undefined,
  trashItem: file => shell.trashItem(file), showItemInFolder: file => shell.showItemInFolder(file),
  // Plain-text encodings depend on the system language (see decodeText in content-files.cjs).
  getLocale: () => app.getLocale(),
  readWorkbook: file => openWorkbook(file, (msg) => logConvert(`${file}: ${msg}`)),
  chooseSavePath: async (name, format) => {
  const [title, filter] = format === "text" ? ["Save text copy", { name: "Text", extensions: ["txt"] }]
    : format === "csv" ? ["Save CSV copy", { name: "CSV", extensions: ["csv"] }]
    : format === "svg" ? ["Save SVG copy", { name: "SVG", extensions: ["svg"] }]
    : format === "excalidraw" ? ["Save Canvas", { name: "Excalidraw", extensions: ["excalidraw"] }]
    : ["Save Markdown copy", { name: "Markdown", extensions: ["md", "markdown"] }];

  const result = await dialog.showSaveDialog(win, { title, defaultPath: name,
    filters: [filter], properties: ["showOverwriteConfirmation", "createDirectory"] });

  return result.canceled ? null : result.filePath;
} });

const saveFiles = createSaveFiles({ chooseSavePath: async (name, format) => {
  const result = await dialog.showSaveDialog(win, { title: "Save File", defaultPath: name,
    filters: [{ name: format.toUpperCase(), extensions: [format] }], properties: ["showOverwriteConfirmation", "createDirectory"] });

  return result.canceled ? null : result.filePath;
} });

let fileDialogOpen = false;

async function openFileDialog(type) {
  if (!win || fileDialogOpen) return;
  const filters = openDialogFilters(type);

  fileDialogOpen = true;
  let result;

  try {
    result = await dialog.showOpenDialog(win, { title: "Open", properties: ["openFile", "multiSelections"], filters });
  } finally {
    fileDialogOpen = false;
  }

  if (!result.canceled) await sendFiles(result.filePaths);
}

let fileMenuState = { kind: "none", busy: false };

function updateFileMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate(fileMenuTemplate({ platform: process.platform, state: fileMenuState,
    send: (channel, command) => win?.webContents.send(channel, command), open: () => openFileDialog() })));
}

if (!app.isPackaged && process.env.FOLIO_TEST_USER_DATA) app.setPath("userData", process.env.FOLIO_TEST_USER_DATA);

// Automated tests drive a window that never appears, so a local run doesn't take over the screen or focus.
const TEST_HIDDEN = !app.isPackaged && process.env.FOLIO_TEST_HIDDEN === "1";

// macOS gives every ordinary app a Dock icon, whatever its windows do. An accessory app has none and can't come
// forward by itself. The test scripts start a copy of Electron that is one from its first moment
// (scripts/electron-path.mjs); this covers a hidden launch of the ordinary Electron, set right away because the Dock
// starts making room for the icon as soon as the app starts.
if (TEST_HIDDEN && process.platform === "darwin") app.setActivationPolicy("accessory");

const DIST = path.join(__dirname, "..", "dist");

// Development only (e.g. http://localhost:5173); ignored by installed builds.
const DEV_URL = !app.isPackaged && process.env.FOLIO_DEV_URL ? new URL(process.env.FOLIO_DEV_URL).origin : null;

const isAppUrl = (url) => {
  try { return url.startsWith("app://folio/") || (!!DEV_URL && new URL(url).origin === DEV_URL); } catch { return false; }
};

// Sent as a response header on app:// (see csp.cjs). The page never needs the network here: PDFs are
// read from disk, and "Open a link" downloads happen in this process.
const CSP = csp({ connect: "'self' data: blob:" });

function isTrustedSender(event) {
  if (!win || event.sender !== win.webContents) return false;
  const url = event.senderFrame?.url ?? "";

  return isAppUrl(url);
}

// Title bar colours follow the app theme (see src/styles.css --bg). Height is one pixel short of
// --topbar-h so the toolbar's bottom border runs underneath the window controls.
const TITLEBAR = {
  dark: { color: "#171717", symbolColor: "#edece9", height: 51 },
  light: { color: "#f5f4f1", symbolColor: "#1c1b19", height: 51 },
};

const IS_MAC = process.platform === "darwin";
const RELEASES_PAGE = "https://github.com/roqusanalytics/doko/releases/latest";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let win = null;

// macOS only installs updates signed with an Apple Developer ID. Release builds made with the Developer ID
// certificate set folioMacSigned (see .github/workflows/release-build.yml); other Mac builds are told about
// new versions and download them from the releases page.
const MAC_SIGNED = !!require("../package.json").folioMacSigned;

const closeCoordinator = createCloseCoordinator({
  getWindow: () => win,
  send: (target, channel, ...args) => target.webContents.send(channel, ...args),
  confirmCrashedClose: async (target) => (await dialog.showMessageBox(target, {
    type: "warning", title: "Close Doko?", buttons: ["Keep open", "Close Doko"], defaultId: 0, cancelId: 0,
    message: "The reader stopped. Unsaved changes may have been lost.",
    detail: "Closing Doko cannot save changes from the stopped reader. Close anyway?",
  })).response === 1,
  notifySaveFailed: (target, result) => dialog.showMessageBox(target, {
    type: "warning", title: "Doko is still open", buttons: ["OK"],
    message: "Couldn't finish saving your changes.",
    detail: result === "timeout" ? "Saving took too long. Your window is still open. Check each tab, then try closing again."
      : "Your window is still open. Resolve the saving error in each tab, then try again.",
  }).catch(() => {}),
  onApproved: (action, target) => {
    if (action === "update" && updater.isReady()) {
      try { updater.quitAndInstall(); }
      catch (error) {
        updater.reportInstallError();
        throw error;
      }
    } else if (action === "quit") {
      app.quit();
    } else {
      target?.close();
    }
  },
});

const updater = createUpdater({
  autoUpdater,
  app,
  macSigned: MAC_SIGNED,
  onStatus: (status) => win?.webContents.send("folio:update-status-changed", status),
  onUpdateError: () => closeCoordinator.abortUpdateClose(),
});

const urlImporter = createUrlImporter({
  resolveDestination,
  confirmLocalAddress,
  captureWebpage,
  session,
  net,
  guardSession,
  app,
  maxBytes: MAX_DOCUMENT_BYTES,
});

const linkOpener = createLinkOpener({
  confirm: async ({ mail, host, detail }) => {
    if (!win) return false;

    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      title: "Open link?",
      message: mail ? "Open this email link in your mail app?" : `Open ${host} in your browser?`,
      detail,
      buttons: [mail ? "Open mail app" : "Open link", "Cancel"],
      defaultId: 0,
      cancelId: 1,
    });

    return response === 0;
  },
  openExternal: (href) => shell.openExternal(href),
});

let windowTheme = "dark";
let windowTransparencyRequested = false;
const WINDOWS_MATERIAL = process.platform === "win32" && Number(require("node:os").release().split(".")[2]) >= 22621;

function applyWindowTransparency() {
  if (!win || win.isDestroyed()) return false;

  let enabled = windowTransparencyRequested && (IS_MAC || WINDOWS_MATERIAL)
    && !nativeTheme.prefersReducedTransparency && !nativeTheme.shouldUseHighContrastColors;

  try {
    if (IS_MAC) win.setVibrancy(enabled ? "sidebar" : null);
    else if (WINDOWS_MATERIAL) win.setBackgroundMaterial(enabled ? "acrylic" : "none");
  } catch { enabled = false; }

  win.setBackgroundColor(enabled ? "#00000000" : TITLEBAR[windowTheme].color);
  win.webContents.send("folio:window-transparency", enabled);

  return enabled;
}

nativeTheme.on("updated", () => applyWindowTransparency());

const pendingFiles = filesFromArgs(process.argv);
let rendererReady = false;

// macOS hands files to the app through "open-file" (Finder, the Dock, "Open With") rather than argv.
// It can fire before the app is ready, so register it right away.
app.on("open-file", (event, file) => {
  event.preventDefault();

  if (!isOpenableFile(file)) return;

  if (win && rendererReady) {
    if (!TEST_HIDDEN) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }

    void sendFile(file);
  } else {
    pendingFiles.push(file);

    if (app.isReady() && !win) createWindow();
  }
});

function filesFromArgs(argv, cwd = process.cwd()) {
  return argv.slice(1).filter(a => !a.startsWith("-") && isOpenableFile(a))
    .map(file => path.resolve(cwd, file)).filter(file => fs.existsSync(file));
}

// The read is async and size-capped like URL downloads: a huge file or a slow network
// share shouldn't freeze the main process or balloon memory in two processes.
async function sendFiles(files) {
  for (const file of files) await sendFile(file);
}

async function sendFile(file) {
  const target = win;

  if (!file || !target) return;

  if (WORD_FILE.test(file)) return sendWordFile(file, target);

  if (XLSX_FILE.test(file)) return sendWorkbookFile(file, target);

  try {
    if (isContentFile(file)) {
      const document = await contentFiles.open(file);

      if (!target.isDestroyed()) target.webContents.send("folio:open-content", document);

      return;
    }

    checkDiskPath(file);
    const data = await readRegular(await fs.promises.realpath(file));

    if (!target.isDestroyed()) target.webContents.send("folio:open-file", { name: path.basename(file), data });
  } catch (err) {
    dialog.showErrorBox("Couldn't open file", `${file}\n\n${err.userMessage ?? err.message}`);
  }
}

// A Word document opens as a PDF, saved next to it ("Report.docx" gets "Report.pdf") so it's there to share
// afterwards. A folder Doko can't write to (a read-only share) just means the PDF isn't kept.
async function sendWordFile(file, target) {
  const send = (channel, payload) => { if (!target.isDestroyed()) target.webContents.send(channel, payload); };
  const original = path.basename(file);
  const token = crypto.randomUUID();
  send("folio:converting", { name: original, token });

  try {
    send("folio:open-file", { ...await openWord(file, (msg) => logConvert(`${file}: ${msg}`)), token });
  } catch (error) {
    logConvert(`${file}: ${error?.stack || error}`);
    send("folio:open-failed", { token, message: `Couldn't convert “${original}” to PDF. ${error?.userMessage ?? ""}`.trim() });
  }
}

// A workbook opens in a tab of its own that shows "Opening…" while the reader works, then fills in or shows the reason.
async function sendWorkbookFile(file, target) {
  const send = (channel, ...args) => { if (!target.isDestroyed()) target.webContents.send(channel, ...args); };
  const original = path.basename(file);
  const token = crypto.randomUUID();
  send("folio:converting", { name: original, token });

  try {
    send("folio:open-content", await contentFiles.open(file), token);
  } catch (error) {
    send("folio:open-failed", { token, message: `Couldn't open “${original}”. ${error?.message ?? ""}`.trim() });
  }
}

function logConvert(msg) {
  try {
    fs.appendFileSync(path.join(app.getPath("userData"), "convert.log"), `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

function createWindow() {
  const windowState = createWindowState({
    statePath: path.join(app.getPath("userData"), "window-state.json"),
    getDisplayWorkArea: (bounds) => screen.getDisplayMatching(bounds).workArea,
  });

  const savedWindow = windowState.load();

  const theme = windowTheme; // the page reports its real theme on load via folio:theme
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    ...savedWindow?.bounds,
    minWidth: 420,
    minHeight: 480,
    show: false,
    backgroundColor: TITLEBAR[theme].color,
    title: "Doko",
    icon: path.join(__dirname, "icon.png"),
    titleBarStyle: "hidden",
    // macOS keeps its traffic lights (inset into the top bar); Windows and Linux draw their window
    // buttons as an overlay on the right.
    // Seed a translucent compositor before the saved preference toggles vibrancy at runtime.
    ...(IS_MAC ? { trafficLightPosition: { x: 18, y: 18 }, vibrancy: "sidebar" } : { titleBarOverlay: TITLEBAR[theme] }),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      plugins: true, // Chromium's PDF viewer, used for printing
      // A hidden window is throttled like a background tab; tests need it to render at full speed.
      backgroundThrottling: !TEST_HIDDEN,
    },
  });

  applyWindowTransparency();

  const cameraOwner = win.webContents;
  const trustedCameraOrigin = isAppUrl;

  // Doko's own page may write (never read) the clipboard, for its Copy buttons.
  const clipboardWrite = (contents, permission, url) =>
    contents === cameraOwner && permission === "clipboard-sanitized-write" && isAppUrl(url ?? "");

  cameraOwner.session.setPermissionCheckHandler((contents, permission, origin, details) =>
    contents === cameraOwner && permission === "media" && trustedCameraOrigin(details.requestingUrl || origin) && details.mediaType === "video");
  cameraOwner.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (clipboardWrite(contents, permission, details.requestingUrl)) return callback(true);

    if (contents !== cameraOwner || permission !== "media" || !details.isMainFrame
      || !trustedCameraOrigin(details.requestingUrl) || !details.mediaTypes?.length
      || details.mediaTypes.some(type => type !== "video")) return callback(false);
    dialog.showMessageBox(win, { type: "question", title: "Use camera for signature?", message: "Allow Doko to use your camera to capture a signature?",
      detail: "Camera images are processed on this device. No microphone is requested.", buttons: ["Allow camera", "Cancel"], defaultId: 1, cancelId: 1 })
      .then(result => callback(result.response === 0)).catch(() => callback(false));
  });

  win.once("ready-to-show", () => {
    if (TEST_HIDDEN) {
      // macOS moves a window back onto the screen as it is shown, wherever it was put. A window that is never
      // shown still paints there (Electron starts it in Chromium's headless mode), so tests can leave it unshown.
      if (IS_MAC) return;
      // Elsewhere a never-shown window doesn't paint, so tests couldn't screenshot it. Show it off-screen instead,
      // without taking focus or adding a taskbar button.
      win.setSkipTaskbar(true);
      win.setPosition(-32000, -32000);
      win.showInactive();

      return;
    }

    if (savedWindow?.maximized) win.maximize();
    win.show();
  });

  const trackedWindow = windowState.attach(win);

  win.on("close", event => {
    trackedWindow.saveNow();

    if (!closeCoordinator.isApproved()) { event.preventDefault(); void closeCoordinator.requestClose("close"); }
  });
  // Native menu accelerators (especially Cmd+W on macOS) run before a DOM keydown.
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.alt) return;
    let command;

    if (input.control && input.key === "Tab") command = input.shift ? "previous" : "next";
    else if (!input.shift && (IS_MAC ? input.meta : input.control)) {
      if (input.key.toLowerCase() === "t") command = "new";

      if (input.key.toLowerCase() === "w") command = "close";
    }

    if (command) { event.preventDefault(); win.webContents.send("folio:tab-command", command); }
  });
  win.loadURL(DEV_URL ? DEV_URL + "/" : "app://folio/index.html");

  // Links inside PDFs open in the default browser, never in-app (see linkOpener).
  win.webContents.setWindowOpenHandler(({ url }) => {
    void linkOpener.open(url);

    return { action: "deny" };
  });
  // Subframes (the print frame) may only show Doko pages, local blob: PDFs, and Chromium's built-in PDF viewer.
  const PDF_VIEWER = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/";
  win.webContents.on("will-frame-navigate", (e) => {
    const allowed = isAppUrl(e.url) || e.url.startsWith("blob:app://folio/") || e.url.startsWith(PDF_VIEWER) || e.url === "about:blank";

    if (!e.isMainFrame && !allowed) e.preventDefault();
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();

      if (/^https?:/.test(url)) void linkOpener.open(url);
    }
  });

  // The shared handshake already saved every reader and obtained discard consent where needed.
  win.webContents.on("will-prevent-unload", event => {
    if (closeCoordinator.isApproved()) event.preventDefault();
  });
  let recoveryAttempts = 0;
  win.webContents.on("render-process-gone", (_event, details) => {
    if (closeCoordinator.isApproved() || !win || win.isDestroyed()) return;
    const target = win;
    rendererReady = false;
    closeCoordinator.handleRendererGone();

    try {
      fs.appendFileSync(path.join(app.getPath("userData"), "recovery.log"),
        `${new Date().toISOString()} renderer stopped: ${details.reason}, exit ${details.exitCode}\n`);
    } catch {}

    const canReload = recoveryAttempts++ === 0;
    void dialog.showMessageBox(target, {
      type: "error", title: "Doko reader stopped",
      message: "The reader stopped unexpectedly. Unsaved changes may have been lost.",
      detail: canReload ? "Reload Doko to reopen the last saved document. Other saved documents remain in your library."
        : "Recovery stopped after another failure. Restart Doko to try again.",
      buttons: canReload ? ["Reload Doko", "Keep open"] : ["Keep open"], defaultId: canReload ? 1 : 0, cancelId: canReload ? 1 : 0,
    }).then(({ response }) => {
      if (canReload && response === 0 && !target.isDestroyed()) target.webContents.reload();
    }).catch(() => {});
  });

  win.on("closed", () => { trackedWindow.dispose(); contentFiles.clear(); saveFiles.clear(); fileMenuState = { kind: "none", busy: false }; updateFileMenu(); win = null; rendererReady = false; closeCoordinator.handleWindowClosed(); });
}

// Asked before Doko opens an address on this computer or the local network, here rather than in the page: a document
// that managed to run code in the page could otherwise use Doko to reach them.
async function confirmLocalAddress(url, addresses, signal) {
  const { response } = await dialog.showMessageBox(win, {
    signal, // closing the tab that asked dismisses the question, as if Cancel was chosen
    type: "warning",
    title: "Open a local address?",
    message: `Open ${url.host}?`,
    detail: `Allow ${url.origin} to connect to the following resolved addresses?\n\n${addresses.join(", ")}\n\n${shortUrl(url)}`,
    buttons: ["Open", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  });

  return response === 0;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A second launch (e.g. double-clicking another PDF) hands its file to the running window.
  app.on("second-instance", (_e, argv, cwd) => {
    const files = filesFromArgs(argv, cwd);

    if (!win || !rendererReady) {
      pendingFiles.push(...files);

      if (!win && app.isReady()) createWindow();

      return;
    }

    if (!TEST_HIDDEN) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }

    void sendFiles(files);
  });

  app.whenReady().then(() => {
    app.setAboutPanelOptions({ applicationName: "Doko" });

    // Refresh the running Dock icon after an in-place app update.
    if (IS_MAC && !TEST_HIDDEN) app.dock.setIcon(path.join(__dirname, "icon.png"));
    protocol.handle("app", async (req) => {
      const { host, pathname } = new URL(req.url);

      if (host !== "folio") return new Response("Not found", { status: 404 });
      let file;

      try { file = path.normalize(path.join(DIST, decodeURIComponent(pathname))); } catch { return new Response("Bad request", { status: 400 }); }

      if (!file.startsWith(DIST + path.sep)) return new Response("Forbidden", { status: 403 });
      const response = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", CSP);

      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    });

    // Only Doko's own page may call into the main process.
    const handle = (channel, listener) => ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedSender(event)) throw new Error("Untrusted sender");

      return listener(event, ...args);
    });

    const on = (channel, listener) => ipcMain.on(channel, (event, ...args) => {
      if (isTrustedSender(event)) listener(event, ...args);
    });

    on("folio:prepared-close", (event, id, result) => {
      if (event.senderFrame !== win?.webContents.mainFrame) return;
      closeCoordinator.resolvePrepared(id, result);
    });
    updateFileMenu();
    handle("folio:open-files", (_event, type) => {
      if (!OPEN_FILE_TYPES.has(type)) throw new Error("Unsupported file type");

      return openFileDialog(type);
    });
    handle("folio:save-file", (_event, request) => saveFiles.save(request));
    registerScreenshots(handle, () => win, { hidden: TEST_HIDDEN, devUrl: DEV_URL,
      fixture: TEST_HIDDEN && process.env.FOLIO_TEST_SCREENSHOT === "1" });
    on("folio:file-menu", (_event, state) => {
      if (!state || !["none", "pdf", "photo", "markdown", "workbook", "html", "canvasDocument"].includes(state.kind) || typeof state.busy !== "boolean") return;
      fileMenuState = { kind: state.kind, busy: state.busy }; updateFileMenu();
    });
    ai.register(handle, (channel, payload) => win?.webContents.send(channel, payload));
    registerPrinting(handle, () => win);
    handle("folio:content-open", (_event, file) => contentFiles.open(file));
    handle("folio:content-save", (_event, id, text, copy, utf8) => contentFiles.save(id, text, copy, utf8));
    handle("folio:content-save-canvas-document", (_event, id, text, copy) => contentFiles.saveCanvasDocument(id, text, copy));
    handle("folio:content-reload", (_event, id) => contentFiles.reload(id));
    handle("folio:content-refresh", (_event, id, selected) => contentFiles.refresh(id, selected));
    handle("folio:content-image", (_event, id, name) => contentFiles.image(id, name));
    handle("folio:content-asset", (_event, id, relative) => contentFiles.asset(id, relative));
    handle("folio:content-trash", async (_event, id, name) => {
      try { return { gallery: await contentFiles.trash(id, name) }; }
      catch (error) { return { error: error.message || "Couldn't move this image to Trash. Try again." }; }
    });
    handle("folio:content-reveal", (_event, id, name) => contentFiles.reveal(id, name));
    handle("folio:content-release", (_event, id) => contentFiles.release(id));

    handle("folio:ready", () => {
      rendererReady = true;
      const files = pendingFiles.splice(0);

      if (files.length) setTimeout(() => void sendFiles(files), 0);

      return files.length > 0;
    });
    // Word documents picked or dropped in Doko (PDFs are read by the page itself).
    handle("folio:open-document", (_event, file) => {
      if (typeof file !== "string" || !WORD_FILE.test(file) || !path.isAbsolute(file)) throw new Error("Not a Word document");

      return openWord(file, (msg) => logConvert(`${file}: ${msg}`));
    });
    // PDF links open directly; webpages are converted to a PDF first. An address on this computer or the local
    // network opens only once the user agrees (cancelling resolves to { cancelled: true }).
    handle("folio:fetch-pdf", (_event, rawUrl, id) => urlImporter.fetchUrl(rawUrl, id));
    handle("folio:cancel-fetch-pdf", (_event, id) => urlImporter.cancel(id));
    handle("folio:app-info", () => updater.getInstallInfo());
    handle("folio:open-installation", () => shell.openPath(updater.getInstallInfo().location));
    handle("folio:open-download", () => shell.openExternal(RELEASES_PAGE));
    handle("folio:download-ocr-model", async (_event, code) => {
      const { downloadOcrModel } = await import("./ocr-download.mjs");

      return downloadOcrModel(code, (url, options) => net.fetch(url, options));
    });
    handle("folio:update-state", () => updater.getStatus());
    handle("folio:auto-update-setting", () => updater.getAutoUpdate());
    handle("folio:set-auto-update-setting", (_event, enabled) => updater.setAutoUpdate(enabled));
    on("folio:check-update", () => void updater.check(true));
    on("folio:install-update", () => {
      if (updater.isReady()) void closeCoordinator.requestClose("update");
    });
    handle("folio:set-window-transparency", (_event, enabled) => {
      if (typeof enabled !== "boolean") throw new TypeError("Window transparency must be a boolean");
      windowTransparencyRequested = enabled;

      return applyWindowTransparency();
    });
    on("folio:theme", (_e, theme) => {
      if (win && Object.hasOwn(TITLEBAR, theme)) {
        if (!IS_MAC) win.setTitleBarOverlay(TITLEBAR[theme]);
        windowTheme = theme;
        nativeTheme.themeSource = theme;
        applyWindowTransparency();
      }
    });

    createWindow();
    updater.setup();
  });

  app.on("before-quit", event => {
    if (win && !closeCoordinator.isApproved()) { event.preventDefault(); void closeCoordinator.requestClose("quit"); }
  });
  // macOS apps stay running with no windows; clicking the Dock icon opens a new one.
  app.on("window-all-closed", () => { if (!IS_MAC) app.quit(); });
  app.on("activate", () => { if (app.isReady() && !win) createWindow(); });
}

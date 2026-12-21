const fs = require('node:fs');
const path = require('node:path');
const { releaseNotesText: defaultReleaseNotesText } = require('./release-notes.cjs');

const UPDATE_INTERVAL_MS = 4 * 60 * 60 * 1000;

function createUpdater({
  autoUpdater,
  app,
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  macSigned = false,
  releaseNotesText = defaultReleaseNotesText,
  onStatus,
  onUpdateError,
  fsModule = fs,
  setIntervalFn = setInterval,
}) {
  const isMac = platform === 'darwin';
  const isLinux = platform === 'linux';
  const notifyOnly = isMac && !macSigned;

  let updateReady = null;
  let updateStatus = { state: 'idle' };
  let updateNotes = '';
  let updatesEnabled = false;
  let automaticUpdates = true;
  let activeUpdate = null;

  function settingsPath() {
    return path.join(app.getPath('userData'), 'update-settings.json');
  }

  function loadUpdatePreference() {
    try {
      automaticUpdates = JSON.parse(fsModule.readFileSync(settingsPath(), 'utf8')).enabled !== false;
    } catch {
      automaticUpdates = true;
    }
  }

  function logUpdate(msg) {
    try {
      fsModule.appendFileSync(path.join(app.getPath('userData'), 'update.log'), `${new Date().toISOString()} ${msg}\n`);
    } catch {}
  }

  function setStatus(status) {
    updateStatus = status;
    onStatus?.(status);
  }

  /** How this copy was installed, which decides how it can be updated. */
  function installKind() {
    if (!app.isPackaged) return 'development';

    if (env.PORTABLE_EXECUTABLE_FILE) return 'portable';

    if (isLinux) return env.APPIMAGE ? 'appimage' : 'package';

    return 'installed';
  }

  function installLocation() {
    if (env.PORTABLE_EXECUTABLE_FILE || env.APPIMAGE) {
      return path.dirname(env.PORTABLE_EXECUTABLE_FILE || env.APPIMAGE);
    }

    const exeDir = path.dirname(app.getPath('exe'));

    // Inside a packaged .app the exe lives in Contents/MacOS; the install folder is where the .app sits.
    return isMac && /\.app[\/\\]Contents[\/\\]MacOS$/.test(exeDir) ? path.resolve(exeDir, '..', '..', '..') : exeDir;
  }

  async function check(manual = false) {
    // Keep the reason (e.g. "system" for apt-managed copies) when a manual check finds updates unsupported.
    if (!updatesEnabled) return setStatus(updateStatus.state === 'unsupported' ? updateStatus : { state: 'unsupported' });

    if ((!manual && !automaticUpdates) || updateReady || activeUpdate) return;
    const operation = { manual, token: null };
    activeUpdate = operation;

    try {
      const result = await autoUpdater.checkForUpdates();

      if (result?.isUpdateAvailable) updateNotes = releaseNotesText(result.updateInfo.releaseNotes);

      if (result?.isUpdateAvailable && notifyOnly) {
        setStatus({ state: 'available', version: result.updateInfo.version, notes: updateNotes });
      } else if (result?.isUpdateAvailable && (manual || automaticUpdates)) {
        operation.token = result.cancellationToken;
        setStatus({ state: 'downloading', version: result.updateInfo.version, notes: updateNotes, percent: 0 });
        await autoUpdater.downloadUpdate(result.cancellationToken);

        if (operation.token?.cancelled && !updateReady) setStatus({ state: 'idle' });
      } else if (result?.isUpdateAvailable) {
        setStatus({ state: 'idle' });
      }
    } catch (error) {
      if (operation.token?.cancelled) setStatus({ state: 'idle' });
      else setStatus({ state: 'error', message: String(error?.message || error).split('\n')[0] });
    } finally {
      activeUpdate = null;
    }
  }

  function setAutoUpdate(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Invalid auto-update preference');
    const filename = settingsPath();
    fsModule.writeFileSync(filename + '.tmp', JSON.stringify({ enabled }));
    fsModule.renameSync(filename + '.tmp', filename);
    automaticUpdates = enabled;
    autoUpdater.autoInstallOnAppQuit = enabled;

    if (!enabled && activeUpdate && !activeUpdate.manual) activeUpdate.token?.cancel();

    if (enabled) void check();

    return enabled;
  }

  function setup() {
    loadUpdatePreference();
    const kind = installKind();

    if (kind === 'package') {
      updateStatus = { state: 'unsupported', message: 'system' };

      return;
    }

    if ((kind === 'development' && !env.FOLIO_UPDATE_TEST) || kind === 'portable') {
      updateStatus = { state: 'unsupported' };

      return;
    }

    updatesEnabled = true;

    if (!app.isPackaged) autoUpdater.forceDevUpdateConfig = true; // reads dev-app-update.yml
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = automaticUpdates;
    autoUpdater.logger = { info: logUpdate, warn: logUpdate, error: logUpdate, debug() {} };
    autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }));
    autoUpdater.on('update-not-available', () => setStatus({ state: 'latest', checkedAt: Date.now() }));
    autoUpdater.on('download-progress', (p) =>
      setStatus({ state: 'downloading', version: updateStatus.version, notes: updateNotes, percent: Math.round(p.percent) }),
    );
    autoUpdater.on('update-downloaded', (info) => {
      updateReady = info.version;
      setStatus({ state: 'ready', version: info.version, notes: releaseNotesText(info.releaseNotes) || updateNotes });
    });
    autoUpdater.on('error', (err) => {
      onUpdateError?.();
      logUpdate(`error: ${err?.stack || err}`);
      setStatus({ state: 'error', message: String(err?.message || err).split('\n')[0] });
    });
    logUpdate(`Doko ${app.getVersion()} (${arch}) starting update checks`);
    void check();
    setIntervalFn(() => void check(), UPDATE_INTERVAL_MS);
  }

  return {
    setup,
    check,
    getStatus: () => updateStatus,
    getAutoUpdate: () => automaticUpdates,
    setAutoUpdate,
    isReady: () => !!updateReady,
    quitAndInstall() {
      autoUpdater.quitAndInstall(true, true);
    },
    reportInstallError() {
      setStatus({ state: 'error', message: "Couldn't restart Doko to install the update. Try again." });
    },
    getInstallInfo: () => ({
      version: app.getVersion(),
      mode: installKind(),
      location: installLocation(),
      platform,
      notifyOnly,
    }),
  };
}

module.exports = { createUpdater };

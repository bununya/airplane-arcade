const { app, BrowserWindow, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');

app.setName('Tanks');
const appDataPath = app.getPath('appData');
const userDataPath = path.join(appDataPath, 'Tanks');
const legacyUserDataPath = path.join(appDataPath, 'airplane-arcade');
const profileMigrationMarker = path.join(userDataPath, '.legacy-profile-migrated');
let selectedUserDataPath = userDataPath;
try {
  if (fs.existsSync(legacyUserDataPath) && !fs.existsSync(profileMigrationMarker)) {
    if (fs.existsSync(userDataPath)) {
      fs.cpSync(legacyUserDataPath, userDataPath, { recursive: true, force: false, errorOnExist: false });
      fs.writeFileSync(profileMigrationMarker, 'complete');
    } else {
      try {
        fs.renameSync(legacyUserDataPath, userDataPath);
      } catch {
        fs.cpSync(legacyUserDataPath, userDataPath, { recursive: true, force: false, errorOnExist: false });
        fs.writeFileSync(profileMigrationMarker, 'complete');
      }
    }
  }
} catch (error) {
  // Keep access to existing records if the profile cannot be migrated.
  console.error('Could not migrate the previous Tanks profile:', error);
  if (fs.existsSync(legacyUserDataPath)) selectedUserDataPath = legacyUserDataPath;
}
app.setPath('userData', selectedUserDataPath);
const updatesSupported = app.isPackaged && process.platform === 'win32';
let updateState = {
  supported: updatesSupported,
  status: updatesSupported ? 'waiting' : 'unsupported',
  currentVersion: app.getVersion(),
  version: null,
  percent: 0,
  transferred: 0,
  total: 0,
  bytesPerSecond: 0,
  errorMessage: ''
};

function logRuntimeEvent(name, details = {}) {
  try {
    const logPath = path.join(app.getPath('userData'), 'tanks-runtime.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `${new Date().toISOString()} ${name} ${JSON.stringify(details)}\n`);
  } catch {}
}

function publishUpdateState(changes = {}) {
  updateState = { ...updateState, ...changes, currentVersion: app.getVersion() };
  const state = { ...updateState };
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('tanks:update-state', state);
    }
  }
  return state;
}

function setupAutoUpdates() {
  // The portable build cannot replace its running executable. Updates are enabled
  // for packaged Windows installs made with the NSIS installer.
  if (!app.isPackaged || process.platform !== 'win32') return;

  const logUpdater = (level, ...items) => {
    const message = items.map((item) => item instanceof Error ? item.stack || item.message : String(item)).join(' ');
    logRuntimeEvent('updater-' + level, { message });
  };
  autoUpdater.logger = {
    info: (...items) => logUpdater('info', ...items),
    warn: (...items) => logUpdater('warning', ...items),
    error: (...items) => logUpdater('error', ...items),
    debug: (...items) => logUpdater('debug', ...items)
  };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => {
    publishUpdateState({ status: 'checking', errorMessage: '' });
  });
  autoUpdater.on('update-available', (info) => {
    publishUpdateState({ status: 'downloading', version: info.version, percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });
    logRuntimeEvent('update-available', { version: info.version });
  });
  autoUpdater.on('update-not-available', (info) => {
    publishUpdateState({ status: 'up-to-date', version: info.version || null, percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });
    logRuntimeEvent('update-not-available', { version: info.version });
  });
  autoUpdater.on('download-progress', (progress) => {
    publishUpdateState({
      status: 'downloading',
      percent: Math.max(0, Math.min(100, progress.percent || 0)),
      transferred: progress.transferred || 0,
      total: progress.total || 0,
      bytesPerSecond: progress.bytesPerSecond || 0
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    publishUpdateState({ status: 'ready', version: info.version, percent: 100, errorMessage: '' });
    logRuntimeEvent('update-downloaded', { version: info.version });
  });
  autoUpdater.on('error', (error) => {
    publishUpdateState({ status: 'error', errorMessage: error?.message || String(error) });
    logRuntimeEvent('updater-error', { message: error?.stack || error?.message || String(error) });
  });

  const checkForUpdates = () => {
    if (['checking', 'downloading', 'ready', 'installing'].includes(updateState.status)) return;
    publishUpdateState({ status: 'checking', errorMessage: '' });
    autoUpdater.checkForUpdates().catch((error) => {
      publishUpdateState({ status: 'error', errorMessage: error?.message || String(error) });
      logRuntimeEvent('updater-check-error', { message: error?.stack || error?.message || String(error) });
    });
  };
  setTimeout(checkForUpdates, 5000).unref();
  setInterval(checkForUpdates, 4 * 60 * 60 * 1000).unref();
}

ipcMain.handle('tanks:get-update-state', () => ({ ...updateState, currentVersion: app.getVersion() }));
ipcMain.handle('tanks:check-for-updates', async () => {
  if (!updatesSupported) return { ...updateState, currentVersion: app.getVersion() };
  if (['checking', 'downloading', 'ready', 'installing'].includes(updateState.status)) return { ...updateState };
  publishUpdateState({ status: 'checking', errorMessage: '' });
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    publishUpdateState({ status: 'error', errorMessage: error?.message || String(error) });
    logRuntimeEvent('updater-check-error', { message: error?.stack || error?.message || String(error) });
  }
  return { ...updateState };
});
ipcMain.handle('tanks:install-update', () => {
  if (!updatesSupported || updateState.status !== 'ready') return { ...updateState };
  publishUpdateState({ status: 'installing' });
  autoUpdater.quitAndInstall(false, true);
  return { ...updateState };
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 980,
    minHeight: 700,
    title: 'Tanks',
    backgroundColor: '#212121',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'tanks.ico' : 'tanks.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  let recoveryUsed = false;
  let unresponsiveTimer = null;
  const recoverRenderer = (reason, details = {}) => {
    logRuntimeEvent('renderer-recovery', { reason, ...details });
    if (recoveryUsed || window.isDestroyed() || window.webContents.isDestroyed()) return;
    recoveryUsed = true;
    setTimeout(() => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.reload();
    }, 800);
  };
  window.webContents.on('render-process-gone', (_event, details) => {
    recoverRenderer('render-process-gone', details);
  });
  window.webContents.on('unresponsive', () => {
    logRuntimeEvent('renderer-unresponsive');
    clearTimeout(unresponsiveTimer);
    unresponsiveTimer = setTimeout(() => recoverRenderer('unresponsive-timeout'), 12000);
  });
  window.webContents.on('responsive', () => {
    clearTimeout(unresponsiveTimer);
    unresponsiveTimer = null;
  });

  window.loadFile(path.join(__dirname, 'src', 'index.html'));
}

ipcMain.on('tanks:set-fullscreen', (event, enabled) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && !window.isDestroyed()) window.setFullScreen(Boolean(enabled));
});

app.on('child-process-gone', (_event, details) => {
  logRuntimeEvent('child-process-gone', details);
});

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdates();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

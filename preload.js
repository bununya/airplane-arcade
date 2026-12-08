const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tanks', {
  setFullscreen: (enabled) => ipcRenderer.send('tanks:set-fullscreen', Boolean(enabled)),
  getUpdateState: () => ipcRenderer.invoke('tanks:get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('tanks:check-for-updates'),
  restartAndInstall: () => ipcRenderer.invoke('tanks:install-update'),
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('tanks:update-state', listener);
    return () => ipcRenderer.removeListener('tanks:update-state', listener);
  }
});

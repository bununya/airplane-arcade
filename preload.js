const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('airplane', {
  setFullscreen: (enabled) => ipcRenderer.send('airplane:set-fullscreen', Boolean(enabled)),
  getUpdateState: () => ipcRenderer.invoke('airplane:get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('airplane:check-for-updates'),
  restartAndInstall: () => ipcRenderer.invoke('airplane:install-update'),
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('airplane:update-state', listener);
    return () => ipcRenderer.removeListener('airplane:update-state', listener);
  }
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('airplane', {
  setFullscreen: (enabled) => ipcRenderer.send('airplane:set-fullscreen', Boolean(enabled))
});

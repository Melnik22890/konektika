const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getNetworkInfo: () => ipcRenderer.invoke('get-network-info'),
  getNetworkSpeed: () => ipcRenderer.invoke('get-network-speed'),
  applySettings: (settings) => ipcRenderer.invoke('apply-settings', settings),
  speedTestDownload: () => ipcRenderer.invoke('speed-test-download'),
  speedTestUpload: () => ipcRenderer.invoke('speed-test-upload'),
  onSpeedTestProgress: (callback) =>
    ipcRenderer.on('speed-test-progress', (event, data) => callback(data)),

  openRegister: () => ipcRenderer.invoke('open-register'),
  registerUser: (data) => ipcRenderer.invoke('register-user', data),
  getCurrentUser: () => ipcRenderer.invoke('get-current-user'),
  onUserLoaded: (callback) => ipcRenderer.on('user-loaded', (event, user) => callback(user))
});
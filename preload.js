const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tdapi', {
  // settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),

  // database
  listChannels: () => ipcRenderer.invoke('channels:list'),
  getFiles: (channelId) => ipcRenderer.invoke('db:getFiles', channelId),
  clearFiles: (channelId) => ipcRenderer.invoke('db:clearFiles', channelId),
  getStats: (channelId) => ipcRenderer.invoke('db:getStats', channelId),
  setFileStatus: (channelId, messageId, status, progress, pathVal, error) =>
    ipcRenderer.invoke('db:setFileStatus', channelId, messageId, status, progress, pathVal, error),

  // dialogs
  selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),

  // telegram
  connect: (payload) => ipcRenderer.invoke('telegram:connect', payload),
  sendCode: (payload) => ipcRenderer.invoke('telegram:sendCode', payload),
  signInCode: (payload) => ipcRenderer.invoke('telegram:signInCode', payload),
  signInPassword: (payload) => ipcRenderer.invoke('telegram:signInPassword', payload),
  isAuthorized: () => ipcRenderer.invoke('telegram:isAuthorized'),
  disconnect: () => ipcRenderer.invoke('telegram:disconnect'),
  scan: (payload) => ipcRenderer.invoke('telegram:scan', payload),
  download: (payload) => ipcRenderer.invoke('telegram:download', payload),
  pause: () => ipcRenderer.invoke('telegram:pause'),
  resume: () => ipcRenderer.invoke('telegram:resume'),
  stop: () => ipcRenderer.invoke('telegram:stop'),
  status: () => ipcRenderer.invoke('telegram:status'),

  // events
  onDownloadEvent: (cb) => ipcRenderer.on('download:event', (_, e) => cb(e)),
  offDownloadEvent: (cb) => ipcRenderer.removeListener('download:event', (_, e) => cb(e)),
  onDownloadState: (cb) => ipcRenderer.on('download:state', (_, e) => cb(e)),
  offDownloadState: (cb) => ipcRenderer.removeListener('download:state', (_, e) => cb(e)),
  onUpdateStatus: (cb) => ipcRenderer.on('updates:status', (_, e) => cb(e)),

  // theme
  getTheme: () => ipcRenderer.invoke('theme:get'),
  setTheme: (themeMode) => ipcRenderer.invoke('theme:set', themeMode),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_, e) => cb(e)),
  offThemeChanged: (cb) => ipcRenderer.removeListener('theme:changed', (_, e) => cb(e)),
});

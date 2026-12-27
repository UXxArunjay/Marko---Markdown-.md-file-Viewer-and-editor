const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getInitialFile: () => ipcRenderer.invoke('get-initial-file'),
  openSpeechSettings: () => ipcRenderer.invoke('open-speech-settings'),
  getGpuPreference: () => ipcRenderer.invoke('get-gpu-preference'),
  setGpuPreference: (v) => ipcRenderer.invoke('set-gpu-preference', v),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  onOpenFile: (callback) => {
    // Single listener only: re-registering (e.g. after a reload) must not open files twice
    ipcRenderer.removeAllListeners('open-file');
    ipcRenderer.on('open-file', (_event, data) => callback(data));
  },
  saveFile: (filePath, content, encoding = 'utf8') => ipcRenderer.invoke('save-file', { filePath, content, encoding }),
  // Real disk path of a dropped / picked File (needed to save it back in place)
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  checkDefaultApp: () => ipcRenderer.invoke('check-default-app'),
  setDefaultApp: () => ipcRenderer.invoke('set-default-app')
});

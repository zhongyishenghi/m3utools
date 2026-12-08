// 白名单式 IPC：不把 ipcRenderer 暴露给页面，页面只能调用下面这些方法
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('m3utools', {
  info: () => ipcRenderer.invoke('app:info'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  listSources: () => ipcRenderer.invoke('sources:list'),
  updateSources: (opts) => ipcRenderer.invoke('sources:update', opts || {}),
  importSources: (files) => ipcRenderer.invoke('sources:import', files || []),
  sourcesReady: () => ipcRenderer.invoke('sources:ready'),
  addSource: (payload) => ipcRenderer.invoke('sources:add', payload || {}),
  removeSource: (file) => ipcRenderer.invoke('sources:remove', { file }),
  onSourcesProgress: (cb) => {
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on('sources:progress', fn);
    return () => ipcRenderer.removeListener('sources:progress', fn);
  },

  search: (keyword, opts) => ipcRenderer.invoke('search:tv', { keyword, ...(opts || {}) }),

  probe: (payload) => ipcRenderer.invoke('probe:one', payload || {}),
  probeResolution: (payload) => ipcRenderer.invoke('probe:resolution', payload || {}),
  cancelProbe: (id) => ipcRenderer.invoke('probe:cancel', id),
  cancelAllProbes: () => ipcRenderer.invoke('probe:cancelAll'),

  play: (payload) => ipcRenderer.invoke('player:play', payload || {}),
  stopPlay: () => ipcRenderer.invoke('player:stop'),
  onPlayerState: (cb) => {
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on('player:state', fn);
    return () => ipcRenderer.removeListener('player:state', fn);
  },

  pickFile: () => ipcRenderer.invoke('file:pick'),
  parseM3u: (text) => ipcRenderer.invoke('m3u:parse', { text }),
  exportFile: (name, content) => ipcRenderer.invoke('file:export', { name, content }),

  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url)
});

const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('s', {
  call: async (method, ...args) => {
    const r = await ipcRenderer.invoke('call', method, ...args)
    if (!r.ok) throw new Error(r.error)
    return r.value
  },
  pick: kind => ipcRenderer.invoke('pick', kind),
  reveal: p => ipcRenderer.invoke('reveal', p),
  gemini: () => ipcRenderer.invoke('gemini'),
  on: f => { const h = (_, e) => f(e); ipcRenderer.on('event', h); return () => ipcRenderer.off('event', h) },
})

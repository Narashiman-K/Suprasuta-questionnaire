// The only things a page may ask the Windows shell to do.
const { contextBridge, ipcRenderer: r } = require('electron');
if (location.protocol === 'suprasuta:') contextBridge.exposeInMainWorld('welcome', { get: () => r.invoke('welcome:get'), pick: (have) => r.invoke('welcome:pick', !!have), begin: (x) => r.invoke('welcome:begin', x) });
else contextBridge.exposeInMainWorld('desktop', { get: () => r.invoke('desktop:get'), set: (x) => r.invoke('desktop:set', x), show: () => r.invoke('desktop:show'), move: () => r.invoke('desktop:move'), agreed: () => r.invoke('desktop:agreed'), agree: (a) => r.invoke('desktop:agree', a), look: (t) => void r.invoke('desktop:look', t) });

const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  initial: () => ipcRenderer.sendSync('ua-init'),
  save: text => ipcRenderer.send('ua-save', text),
  cancel: () => ipcRenderer.send('ua-cancel'),
  onError: cb => ipcRenderer.on('ua-error', (_e, m) => cb(m)),
});
// Textos de la interfaz en el idioma elegido (Ajustes -> Idioma). Las claves son el texto en inglés.
const L = ipcRenderer.sendSync('i18n');
const t = (key, vars) => (L.dict[key] || key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
contextBridge.exposeInMainWorld('i18n', {
  lang: L.lang,
  t,
  apply(root = document) {
    document.documentElement.lang = L.lang;
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  },
});

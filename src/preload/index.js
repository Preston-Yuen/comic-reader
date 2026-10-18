import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer, webUtils } from 'electron'

// Custom APIs for renderer
const api = {
  // importing
  importFiles: () => ipcRenderer.invoke('import:files'),
  importFolder: () => ipcRenderer.invoke('import:folder'),
  importPaths: (paths) => ipcRenderer.invoke('import:paths', paths),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onImportProgress: (cb) => {
    const handler = (_, p) => cb(p)
    ipcRenderer.on('import:progress', handler)
    return () => ipcRenderer.removeListener('import:progress', handler)
  },

  // library + reader
  listBooks: () => ipcRenderer.invoke('library:list'),
  openBook: (id) => ipcRenderer.invoke('reader:open', id),
  saveProgress: (id, page) => ipcRenderer.invoke('reader:save', id, page),

  // collections
  listCollections: () => ipcRenderer.invoke('collections:all'),
  createCollection: (name) => ipcRenderer.invoke('collections:create', name),
  renameCollection: (id, name) => ipcRenderer.invoke('collections:rename', id, name),
  deleteCollection: (id) => ipcRenderer.invoke('collections:delete', id),
  addToCollection: (id, bookIds) => ipcRenderer.invoke('collections:add', id, bookIds),
  removeFromCollection: (id, bookIds) => ipcRenderer.invoke('collections:remove', id, bookIds),
  reorderCollection: (id, orderedIds) => ipcRenderer.invoke('collections:reorder', id, orderedIds),

  // editing
  rateBook: (id, rating) => ipcRenderer.invoke('books:rate', id, rating),
  updateBook: (id, fields) => ipcRenderer.invoke('books:update', id, fields),
  deleteBooks: (ids) => ipcRenderer.invoke('books:delete', ids)
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}

import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer } from 'electron'


// Custom APIs for renderer
const api = {
  importFiles: () => ipcRenderer.invoke('import:files'),
  importFolder: () => ipcRenderer.invoke('import:folder'),
  listBooks: () => ipcRenderer.invoke('library:list'),
  openBook: (id) => ipcRenderer.invoke('reader:open', id),
  saveProgress: (id, page) => ipcRenderer.invoke('reader:save', id, page),
  listCollections: () => ipcRenderer.invoke('collections:all'),
  createCollection: (name) => ipcRenderer.invoke('collections:create', name),
  renameCollection: (id, name) => ipcRenderer.invoke('collections:rename', id, name),
  deleteCollection: (id) => ipcRenderer.invoke('collections:delete', id),
  addToCollection: (id, bookIds) => ipcRenderer.invoke('collections:add', id, bookIds),
  removeFromCollection: (id, bookIds) => ipcRenderer.invoke('collections:remove', id, bookIds),
  reorderCollection: (id, orderedIds) => ipcRenderer.invoke('collections:reorder', id, orderedIds),
  rateBook: (id, rating) => ipcRenderer.invoke('books:rate', id, rating)
}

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

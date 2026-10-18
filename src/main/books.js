import { ipcMain } from 'electron'
import { promises as fs } from 'fs'
import { resolve, sep } from 'path'
import db from './db'
import { libDir, coverDir } from './importer'
import { releaseBook } from './reader'

const cleanIds = (ids) => (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger)

// only ever delete files that live inside the app's own library / covers folders
const isInside = (dir, file) => {
  const d = resolve(dir) + sep
  return resolve(file).startsWith(d)
}

async function removeFile(dir, file) {
  if (!file || !isInside(dir, file)) return
  await fs.rm(file, { force: true, maxRetries: 4, retryDelay: 150 }).catch((err) => {
    console.error('Could not delete', file, '-', err.message)
  })
}

export function registerBookHandlers() {
  // fields: { title?: string, rtl?: boolean }
  ipcMain.handle('books:update', (_, id, fields) => {
    const sets = []
    const vals = []
    if (typeof fields?.title === 'string') {
      const title = fields.title.trim().slice(0, 200)
      if (!title) return { error: "Title can't be empty" }
      sets.push('title = ?')
      vals.push(title)
    }
    if (fields && 'rtl' in fields) {
      sets.push('rtl = ?')
      vals.push(fields.rtl ? 1 : 0)
    }
    if (sets.length) {
      db.prepare(`UPDATE books SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id)
    }
    return { ok: true }
  })

  // removes the app's copy + cover. Progress, ratings and collection entries go with it.
  ipcMain.handle('books:delete', async (_, bookIds) => {
    const get = db.prepare('SELECT path, cover_path FROM books WHERE id = ?')
    const del = db.prepare('DELETE FROM books WHERE id = ?')
    let removed = 0
    for (const id of cleanIds(bookIds)) {
      const row = get.get(id)
      if (!row) continue
      await releaseBook(id) // let go of the file first, or Windows refuses to delete it
      del.run(id)
      removed++
      await removeFile(libDir(), row.path)
      await removeFile(coverDir(), row.cover_path)
    }
    return { removed }
  })
}

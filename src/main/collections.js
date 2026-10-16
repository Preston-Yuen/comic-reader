import { ipcMain } from 'electron'
import db from './db'

const nextPos = db.prepare(
  'SELECT COALESCE(MAX(position), -1) + 1 AS p FROM collection_books WHERE collection_id = ?'
)
const insertItem = db.prepare(
  'INSERT OR IGNORE INTO collection_books (collection_id, book_id, position) VALUES (?, ?, ?)'
)

const cleanIds = (ids) => (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger)
const cleanName = (name) =>
  String(name ?? '')
    .trim()
    .slice(0, 80)

export function getOrCreateCollection(name) {
  const clean = cleanName(name)
  if (!clean) throw new Error('Name required')
  const row = db.prepare('SELECT id FROM collections WHERE name = ?').get(clean)
  if (row) return row.id
  return db.prepare('INSERT INTO collections (name) VALUES (?)').run(clean).lastInsertRowid
}

// appends to the end of the collection; books already in it are left where they are
export function addToCollection(collectionId, bookIds) {
  db.transaction((ids) => {
    for (const id of ids) insertItem.run(collectionId, id, nextPos.get(collectionId).p)
  })(cleanIds(bookIds))
}

export function registerCollectionHandlers() {
  ipcMain.handle('collections:all', () => ({
    collections: db.prepare('SELECT id, name FROM collections ORDER BY name COLLATE NOCASE').all(),
    items: db.prepare('SELECT collection_id, book_id, position FROM collection_books').all()
  }))

  ipcMain.handle('collections:create', (_, name) => {
    const clean = cleanName(name)
    if (!clean) return { error: "Name can't be empty" }
    return { id: getOrCreateCollection(clean) }
  })

  ipcMain.handle('collections:rename', (_, id, name) => {
    const clean = cleanName(name)
    if (!clean) return { error: "Name can't be empty" }
    try {
      db.prepare('UPDATE collections SET name = ? WHERE id = ?').run(clean, id)
      return { ok: true }
    } catch {
      return { error: 'A collection with that name already exists' }
    }
  })

  // deletes the collection only, never the comics
  ipcMain.handle('collections:delete', (_, id) => {
    db.prepare('DELETE FROM collections WHERE id = ?').run(id)
  })

  ipcMain.handle('collections:add', (_, id, bookIds) => addToCollection(id, bookIds))

  ipcMain.handle('collections:remove', (_, id, bookIds) => {
    const del = db.prepare('DELETE FROM collection_books WHERE collection_id = ? AND book_id = ?')
    db.transaction((ids) => {
      for (const b of ids) del.run(id, b)
    })(cleanIds(bookIds))
  })

  // orderedIds = every book in the collection, in the new order
  ipcMain.handle('collections:reorder', (_, id, orderedIds) => {
    const upd = db.prepare(
      'UPDATE collection_books SET position = ? WHERE collection_id = ? AND book_id = ?'
    )
    db.transaction((ids) => {
      ids.forEach((bookId, i) => upd.run(i, id, bookId))
    })(cleanIds(orderedIds))
  })

  ipcMain.handle('books:rate', (_, id, rating) => {
    const r = Math.max(0, Math.min(5, Math.floor(Number(rating)) || 0))
    db.prepare('UPDATE books SET rating = ? WHERE id = ?').run(r, id)
  })
}

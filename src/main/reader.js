import { ipcMain } from 'electron'
import db from './db'
import { openBook } from './formats'

// the open book (archive index / file handle), plus a few rendered pages kept for speed
let cache = { id: null, promise: null }
const pageCache = new Map()
const MAX_CACHED_PAGES = 8

async function loadBook(id) {
  const row = db.prepare('SELECT path, format FROM books WHERE id = ?').get(id)
  if (!row) throw new Error('Book not found')
  return openBook(row.format, row.path)
}

function getBook(id) {
  if (cache.id !== id) {
    // close the previously open book
    cache.promise?.then((b) => b.close()).catch(() => {})
    pageCache.clear()
    cache = {
      id,
      promise: loadBook(id).catch((e) => {
        if (cache.id === id) cache = { id: null, promise: null }
        throw e
      })
    }
  }
  return cache.promise
}

function getPage(id, index) {
  const key = `${id}:${index}`
  let p = pageCache.get(key)
  if (p) {
    pageCache.delete(key) // re-added below so recently used pages stay cached
  } else {
    p = getBook(id).then((book) => book.getPage(index))
    p.catch(() => pageCache.delete(key))
  }
  pageCache.set(key, p)
  while (pageCache.size > MAX_CACHED_PAGES) pageCache.delete(pageCache.keys().next().value)
  return p
}

// Windows won't delete a file that's still open, so anything that deletes a comic
// calls this first
export async function releaseBook(id) {
  if (cache.id !== id) return
  const pending = cache.promise
  cache = { id: null, promise: null }
  pageCache.clear()
  try {
    await (await pending).close()
  } catch {
    // it never opened, nothing to close
  }
}

// handles comic://page/<bookId>/<pageIndex>
export async function servePage(url) {
  const [, idStr, indexStr] = url.pathname.split('/')
  const id = parseInt(idStr, 10)
  const index = parseInt(indexStr, 10)
  try {
    const book = await getBook(id)
    if (!(index >= 0 && index < book.pageCount)) {
      return new Response('Page not found', { status: 404 })
    }
    const { data, mime } = await getPage(id, index)
    return new Response(data, { headers: { 'Content-Type': mime } })
  } catch (err) {
    console.error(err)
    return new Response('Error', { status: 500 })
  }
}

export function registerReaderHandlers() {
  ipcMain.handle('reader:open', async (_, id) => {
    const book = await getBook(id)
    const row = db
      .prepare(
        `SELECT b.title, b.rtl, p.current_page
         FROM books b LEFT JOIN progress p ON p.book_id = b.id
         WHERE b.id = ?`
      )
      .get(id)
    db.prepare(`UPDATE progress SET last_read = datetime('now') WHERE book_id = ?`).run(id)

    const saved = row.current_page ?? 0
    const finished = book.pageCount > 1 && saved >= book.pageCount - 1
    return {
      id,
      title: row.title,
      rtl: !!row.rtl,
      page_count: book.pageCount,
      // a finished comic reopens from the beginning
      current_page: finished ? 0 : Math.min(saved, book.pageCount - 1)
    }
  })

  ipcMain.handle('reader:save', (_, id, page) => {
    const p = Math.max(0, Math.floor(Number(page)) || 0)
    db.prepare(
      `UPDATE progress SET current_page = ?, last_read = datetime('now') WHERE book_id = ?`
    ).run(p, id)
  })
}

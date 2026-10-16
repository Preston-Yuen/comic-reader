import { ipcMain } from 'electron'
import { promises as fs } from 'fs'
import { extname } from 'path'
import StreamZip from 'node-stream-zip'
import db from './db'

const IMG = /\.(jpe?g|png|webp|gif)$/i
const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

// keep the currently open book in memory so page turns are instant
let cache = { id: null, promise: null }

async function loadBook(id) {
  const row = db.prepare('SELECT path FROM books WHERE id = ?').get(id)
  if (!row) throw new Error('Book not found')
  const zip = new StreamZip.async({ file: row.path })
  const pages = Object.values(await zip.entries())
    .filter((e) => !e.isDirectory && IMG.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return { zip, pages }
}

function getBook(id) {
  if (cache.id !== id) {
    // close the previously open book's file handle
    cache.promise?.then((b) => b.zip.close()).catch(() => {})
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

// handles comic://page/<bookId>/<pageIndex>
export async function servePage(url) {
  const [, idStr, indexStr] = url.pathname.split('/')
  const id = parseInt(idStr, 10)
  const index = parseInt(indexStr, 10)
  try {
    const { zip, pages } = await getBook(id)
    const name = pages[index]
    if (!name) return new Response('Page not found', { status: 404 })
    const data = await zip.entryData(name)
    return new Response(data, {
      headers: { 'Content-Type': MIME[extname(name).toLowerCase()] || 'image/jpeg' }
    })
  } catch (err) {
    console.error(err)
    return new Response('Error', { status: 500 })
  }
}

export function registerReaderHandlers() {
  ipcMain.handle('reader:open', async (_, id) => {
    const { pages } = await getBook(id)
    const row = db
      .prepare(
        `SELECT b.title, p.current_page
         FROM books b LEFT JOIN progress p ON p.book_id = b.id
         WHERE b.id = ?`
      )
      .get(id)
    db.prepare(`UPDATE progress SET last_read = datetime('now') WHERE book_id = ?`).run(id)
    return {
      id,
      title: row.title,
      page_count: pages.length,
      current_page: Math.min(row.current_page ?? 0, pages.length - 1)
    }
  })

  ipcMain.handle('reader:save', (_, id, page) => {
    const p = Math.max(0, Math.floor(Number(page)) || 0)
    db.prepare(
      `UPDATE progress SET current_page = ?, last_read = datetime('now') WHERE book_id = ?`
    ).run(p, id)
  })
}

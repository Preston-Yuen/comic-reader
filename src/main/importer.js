import { app, dialog, ipcMain, nativeImage } from 'electron'
import { promises as fs } from 'fs'
import { join, basename, dirname, extname } from 'path'
import db from './db'
import { getOrCreateCollection, addToCollection } from './collections'
import { EXTENSIONS, detectFormat, openBook } from './formats'
import { natural } from './formats/util'

export const libDir = () => join(app.getPath('userData'), 'library')
export const coverDir = () => join(app.getPath('userData'), 'covers')

const isSupported = (f) => EXTENSIONS.includes(extname(f).slice(1).toLowerCase())

// walk a folder recursively, yielding every file path
async function* walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* walk(p)
    else yield p
  }
}

// picks a filename inside the library. Same name + same size = same file (duplicate).
// Same name but different size = different comic, so it gets "(1)", "(2)", ...
async function pickDest(src) {
  const size = (await fs.stat(src)).size
  const ext = extname(src)
  const base = basename(src, ext)
  for (let n = 0; ; n++) {
    const dest = join(libDir(), n === 0 ? `${base}${ext}` : `${base} (${n})${ext}`)
    try {
      if ((await fs.stat(dest)).size === size) return { dest, duplicate: true }
    } catch {
      return { dest, duplicate: false }
    }
  }
}

// small thumbnail so a big library stays light on memory
function makeCover({ data, mime }) {
  try {
    const img = nativeImage.createFromBuffer(Buffer.from(data))
    if (!img.isEmpty()) {
      const out = img.getSize().width > 400 ? img.resize({ width: 400, quality: 'good' }) : img
      return { data: out.toJPEG(85), ext: '.jpg' }
    }
  } catch {
    // fall through to the original image
  }
  const ext = { 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[mime] || '.jpg'
  return { data: Buffer.from(data), ext }
}

// returns { id, isNew } or { error }
async function importBook(src) {
  const format = await detectFormat(src)
  if (!format) return { error: 'unsupported or unreadable file' }

  const { dest, duplicate } = await pickDest(src)
  if (duplicate) {
    const row = db.prepare('SELECT id FROM books WHERE path = ?').get(dest)
    if (row) return { id: row.id, isNew: false }
  }

  await fs.copyFile(src, dest)

  let book
  let id = null
  try {
    book = await openBook(format, dest)
    if (!book.pageCount) throw new Error('no pages found')

    const cover = makeCover(await book.getPage(0))

    id = db
      .prepare('INSERT INTO books (title, format, path, page_count) VALUES (?, ?, ?, ?)')
      .run(basename(src, extname(src)), format, dest, book.pageCount).lastInsertRowid

    const coverPath = join(coverDir(), `${id}${cover.ext}`)
    await fs.writeFile(coverPath, cover.data)

    db.prepare('UPDATE books SET cover_path = ? WHERE id = ?').run(coverPath, id)
    db.prepare('INSERT INTO progress (book_id) VALUES (?)').run(id)
    return { id, isNew: true }
  } catch (err) {
    console.error('Import failed:', src, '-', err.message)
    if (id) db.prepare('DELETE FROM books WHERE id = ?').run(id)
    try {
      await book?.close()
    } catch {
      // ignore
    }
    book = null
    await fs.unlink(dest).catch(() => {})
    return { error: err.message }
  } finally {
    try {
      await book?.close()
    } catch {
      // ignore
    }
  }
}

// paths can be files and/or folders. A folder becomes a collection (named after the
// folder, ordered by filename); loose files are just added to the library.
async function importMany(paths, onProgress) {
  await fs.mkdir(libDir(), { recursive: true })
  await fs.mkdir(coverDir(), { recursive: true })

  const files = [] // { f, group }
  for (const p of paths) {
    let st
    try {
      st = await fs.stat(p)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      for await (const f of walk(p)) if (isSupported(f)) files.push({ f, group: true })
    } else if (isSupported(p)) {
      files.push({ f: p, group: false })
    }
  }
  files.sort((a, b) => natural(a.f, b.f))

  let added = 0
  let skipped = 0
  const groups = new Map() // folder name -> book ids, in order
  for (const [i, { f, group }] of files.entries()) {
    onProgress?.({ done: i, total: files.length, name: basename(f) })
    const r = await importBook(f)
    if (r.error) {
      skipped++
      continue
    }
    if (r.isNew) added++
    if (group) {
      const name = basename(dirname(f)) || 'Imported'
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(r.id)
    }
  }
  onProgress?.({ done: files.length, total: files.length, name: '' })

  for (const [name, ids] of groups) addToCollection(getOrCreateCollection(name), ids)
  return { added, skipped, collections: groups.size }
}

// sends progress updates to the window that asked for the import
const progressTo = (event) => (p) => {
  try {
    event.sender.send('import:progress', p)
  } catch {
    // window closed
  }
}

export function registerImportHandlers() {
  const empty = { added: 0, skipped: 0, collections: 0 }

  ipcMain.handle('import:files', async (event) => {
    const r = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Comics & books', extensions: EXTENSIONS }]
    })
    return r.canceled ? empty : importMany(r.filePaths, progressTo(event))
  })

  ipcMain.handle('import:folder', async (event) => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return r.canceled ? empty : importMany(r.filePaths, progressTo(event))
  })

  // files or folders dropped onto the window
  ipcMain.handle('import:paths', async (event, paths) => {
    const list = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === 'string')
    return list.length ? importMany(list, progressTo(event)) : empty
  })
}

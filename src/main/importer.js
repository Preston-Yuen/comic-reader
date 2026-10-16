import { app, dialog, ipcMain } from 'electron'
import { promises as fs } from 'fs'
import { join, basename, dirname, extname } from 'path'
import StreamZip from 'node-stream-zip'
import db from './db'
import { getOrCreateCollection, addToCollection } from './collections'

const IMG = /\.(jpe?g|png|webp|gif)$/i
const libDir = () => join(app.getPath('userData'), 'library')
export const coverDir = () => join(app.getPath('userData'), 'covers')

const isCbz = (f) => extname(f).toLowerCase() === '.cbz'
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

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

// returns { id, isNew }, or null if the file couldn't be imported
async function importCbz(src) {
  const { dest, duplicate } = await pickDest(src)

  if (duplicate) {
    const row = db.prepare('SELECT id FROM books WHERE path = ?').get(dest)
    if (row) return { id: row.id, isNew: false }
  }

  await fs.copyFile(src, dest)

  let zip
  try {
    zip = new StreamZip.async({ file: dest })
    const pages = Object.values(await zip.entries())
      .filter((e) => !e.isDirectory && IMG.test(e.name))
      .map((e) => e.name)
      .sort(natural)

    if (!pages.length) throw new Error('No images in archive')

    const id = db
      .prepare('INSERT INTO books (title, format, path, page_count) VALUES (?, ?, ?, ?)')
      .run(basename(src, extname(src)), 'cbz', dest, pages.length).lastInsertRowid

    // first page = cover
    const coverPath = join(coverDir(), `${id}${extname(pages[0])}`)
    await fs.writeFile(coverPath, await zip.entryData(pages[0]))

    db.prepare('UPDATE books SET cover_path = ? WHERE id = ?').run(coverPath, id)
    db.prepare('INSERT INTO progress (book_id) VALUES (?)').run(id)
    return { id, isNew: true }
  } catch (err) {
    console.error('Import failed:', src, err.message)
    await zip?.close().catch(() => {})
    zip = null
    await fs.unlink(dest).catch(() => {})
    return null
  } finally {
    await zip?.close().catch(() => {})
  }
}

// groupByFolder: every folder that directly contains comics becomes a collection,
// ordered by filename (Issue 2 before Issue 10)
async function importMany(paths, groupByFolder) {
  await fs.mkdir(libDir(), { recursive: true })
  await fs.mkdir(coverDir(), { recursive: true })

  const files = []
  for (const p of paths) {
    if ((await fs.stat(p)).isDirectory()) {
      for await (const f of walk(p)) if (isCbz(f)) files.push(f)
    } else if (isCbz(p)) {
      files.push(p)
    }
  }
  files.sort(natural)

  let added = 0
  const groups = new Map() // folder name -> book ids, in order
  for (const f of files) {
    const r = await importCbz(f)
    if (!r) continue
    if (r.isNew) added++
    if (groupByFolder) {
      const name = basename(dirname(f)) || 'Imported'
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(r.id)
    }
  }

  for (const [name, ids] of groups) addToCollection(getOrCreateCollection(name), ids)
  return { added, collections: groups.size }
}

export function registerImportHandlers() {
  ipcMain.handle('import:files', async () => {
    const r = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Comics', extensions: ['cbz'] }]
    })
    return r.canceled ? { added: 0, collections: 0 } : importMany(r.filePaths, false)
  })

  ipcMain.handle('import:folder', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return r.canceled ? { added: 0, collections: 0 } : importMany(r.filePaths, true)
  })
}

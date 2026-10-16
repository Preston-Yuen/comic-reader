import { ipcMain, protocol, net } from 'electron'
import { join, basename } from 'path'
import { pathToFileURL } from 'url'
import db from './db'
import { coverDir } from './importer'
import { servePage } from './reader'

// must be called BEFORE the app is ready
export function registerCoverScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'comic', privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

export function registerLibraryHandlers() {
  // comic://cover/3.jpg -> <userData>/covers/3.jpg
  protocol.handle('comic', (req) => {
    const url = new URL(req.url)
    if (url.hostname === 'page') return servePage(url)
    // otherwise: comic://cover/3.jpg
    const name = basename(decodeURIComponent(url.pathname))
    return net.fetch(pathToFileURL(join(coverDir(), name)).toString())
  })

  ipcMain.handle('library:list', () =>
    db
      .prepare(
        `SELECT b.id, b.title, b.format, b.page_count, b.cover_path, b.date_added, b.rating,
                p.current_page, p.last_read
         FROM books b
         LEFT JOIN progress p ON p.book_id = b.id
         ORDER BY b.title COLLATE NOCASE`
      )
      .all()
      .map((b) => ({
        ...b,
        cover_url: b.cover_path ? `comic://cover/${basename(b.cover_path)}` : null
      }))
  )
}

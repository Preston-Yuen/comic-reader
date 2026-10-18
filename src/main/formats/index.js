import { promises as fs } from 'fs'
import { extname } from 'path'
import { open as openZip } from './zip.js'
import { open as openRar } from './rar.js'
import { open as openMupdf } from './mupdf.js'
import { open as openEpub } from './epub.js'

export const EXTENSIONS = ['cbz', 'cbr', 'pdf', 'epub']

// Looks at the file's first bytes, not just its name: plenty of ".cbr" files are really
// zips and the other way around.
// Returns 'cbz' | 'cbr' | 'pdf' | 'epub', or null if we can't read it.
export async function detectFormat(path) {
  const ext = extname(path).toLowerCase().slice(1)
  if (!EXTENSIONS.includes(ext)) return null

  const fh = await fs.open(path, 'r')
  const head = Buffer.alloc(1024)
  const { bytesRead } = await fh.read(head, 0, 1024, 0)
  await fh.close()

  const sig = head.subarray(0, bytesRead)
  const isZip = sig[0] === 0x50 && sig[1] === 0x4b
  const isRar = sig.toString('latin1', 0, 4) === 'Rar!'
  const isPdf = sig.toString('latin1').includes('%PDF')

  if (ext === 'pdf') return isPdf ? 'pdf' : null
  if (ext === 'epub') return isZip ? 'epub' : null
  if (isZip) return 'cbz'
  if (isRar) return 'cbr'
  return null
}

// Every format returns the same thing:
//   { pageCount, getPage(i) -> { data, mime }, close() }
export async function openBook(format, path) {
  switch (format) {
    case 'cbz':
      return openZip(path)
    case 'cbr':
      return openRar(path)
    case 'pdf':
      return openMupdf(path, 'application/pdf')
    case 'epub':
      return openEpub(path)
    default:
      throw new Error(`Unsupported format: ${format}`)
  }
}

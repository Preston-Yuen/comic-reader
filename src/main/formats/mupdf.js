// PDF (and text-style EPUB) rendering through MuPDF (WASM). Every page is rendered
// to a JPEG, so the reader treats it exactly like a comic image.
import fs from 'fs'

// mupdf is ESM-only with top-level await, so it has to be loaded with import()
let mupdfPromise
const getMupdf = () => (mupdfPromise ??= import('mupdf'))

const LONG_EDGE = 2000 // px, for the longest side of a rendered page

function fileStream(mupdf, path) {
  const fd = fs.openSync(path, 'r')
  return new mupdf.Stream({
    fileSize: () => fs.fstatSync(fd).size,
    read: (mem, off, len, pos) => fs.readSync(fd, mem, off, len, pos),
    close: () => fs.closeSync(fd)
  })
}

export async function open(path, magic, { reflow = false } = {}) {
  const mupdf = await getMupdf()
  const doc = mupdf.Document.openDocument(fileStream(mupdf, path), magic)

  if (doc.needsPassword()) {
    doc.destroy()
    throw new Error('Password-protected files are not supported')
  }
  if (reflow) doc.layout(600, 900, 14) // page size + font size for text books

  return {
    pageCount: doc.countPages(),
    getPage: async (i) => {
      const page = doc.loadPage(i)
      try {
        const [x0, y0, x1, y1] = page.getBounds()
        const scale = Math.max(1, Math.min(4, LONG_EDGE / Math.max(x1 - x0, y1 - y0)))
        const pix = page.toPixmap(
          mupdf.Matrix.scale(scale, scale),
          mupdf.ColorSpace.DeviceRGB,
          false,
          true
        )
        try {
          return { data: Buffer.from(pix.asJPEG(85)), mime: 'image/jpeg' }
        } finally {
          pix.destroy()
        }
      } finally {
        page.destroy()
      }
    },
    close: () => doc.destroy()
  }
}

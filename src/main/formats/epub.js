// .epub
//  - comic-style EPUBs (every page is an image): the images are pulled out directly,
//    full size and edge to edge
//  - everything else (novels, text-heavy books): rendered page by page with MuPDF
import StreamZip from 'node-stream-zip'
import { posix } from 'path'
import { mimeFor } from './util.js'
import { open as openMupdf } from './mupdf.js'

const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return m ? (m[1] ?? m[2]) : null
}
const decode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
const text = async (zip, name) => (await zip.entryData(name)).toString('utf8')

// returns the page image paths in reading order, or null if this isn't a comic-style EPUB
async function comicImages(zip) {
  const container = await text(zip, 'META-INF/container.xml')
  const opfPath = decode(attr(/<rootfile\b[^>]*>/i.exec(container)?.[0] ?? '', 'full-path') ?? '')
  if (!opfPath) return null
  const opf = await text(zip, opfPath)
  const opfDir = posix.dirname(opfPath)

  const manifest = new Map()
  for (const m of opf.matchAll(/<item\b[^>]*>/gi)) {
    const id = attr(m[0], 'id')
    const href = attr(m[0], 'href')
    if (id && href) manifest.set(id, decode(href))
  }
  const spine = [...opf.matchAll(/<itemref\b[^>]*>/gi)]
    .map((m) => manifest.get(attr(m[0], 'idref')))
    .filter(Boolean)
  if (!spine.length) return null

  const images = []
  let pagesWithImage = 0
  let textChars = 0

  for (const href of spine) {
    const docPath = posix.normalize(posix.join(opfDir, href))
    let html
    try {
      html = await text(zip, docPath)
    } catch {
      continue
    }
    const found = []
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const src = attr(m[0], 'src')
      if (src) found.push(src)
    }
    for (const m of html.matchAll(/<image\b[^>]*>/gi)) {
      const src = attr(m[0], 'xlink:href') ?? attr(m[0], 'href')
      if (src) found.push(src)
    }
    if (found.length) pagesWithImage++
    for (const src of found) {
      if (/^(https?:|data:)/i.test(src)) continue
      images.push(posix.normalize(posix.join(posix.dirname(docPath), decode(src))))
    }
    textChars += html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim().length
  }

  const mostlyImages = pagesWithImage >= spine.length * 0.7
  const littleText = textChars / spine.length < 150
  return mostlyImages && littleText && images.length ? images : null
}

export async function open(path) {
  const zip = new StreamZip.async({ file: path })
  let images = null
  try {
    images = await comicImages(zip)
  } catch {
    images = null
  }

  if (!images) {
    await zip.close().catch(() => {})
    return openMupdf(path, 'application/epub+zip', { reflow: true })
  }

  return {
    pageCount: images.length,
    getPage: async (i) => ({ data: await zip.entryData(images[i]), mime: mimeFor(images[i]) }),
    close: () => zip.close().catch(() => {})
  }
}

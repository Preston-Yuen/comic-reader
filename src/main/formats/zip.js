// .cbz (and .cbr files that are really zips)
import StreamZip from 'node-stream-zip'
import { natural, isPageImage, mimeFor } from './util.js'

export async function open(path) {
  const zip = new StreamZip.async({ file: path })
  try {
    const pages = Object.values(await zip.entries())
      .filter((e) => !e.isDirectory && isPageImage(e.name))
      .map((e) => e.name)
      .sort(natural)

    return {
      pageCount: pages.length,
      getPage: async (i) => ({ data: await zip.entryData(pages[i]), mime: mimeFor(pages[i]) }),
      close: () => zip.close().catch(() => {})
    }
  } catch (err) {
    await zip.close().catch(() => {})
    throw err
  }
}

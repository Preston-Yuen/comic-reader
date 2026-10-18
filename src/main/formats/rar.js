// .cbr (RAR). Pages are extracted one at a time into a temp folder, read, then deleted,
// so memory stays low no matter how big the archive is.
import { createExtractorFromFile } from 'node-unrar-js'
import { promises as fs } from 'fs'
import os from 'os'
import { join } from 'path'
import { natural, isPageImage, mimeFor } from './util.js'

export async function open(path) {
  const tmp = await fs.mkdtemp(join(os.tmpdir(), 'comic-rar-'))
  try {
    const extractor = await createExtractorFromFile({ filepath: path, targetPath: tmp })
    const pages = [...extractor.getFileList().fileHeaders]
      .filter((h) => !h.flags.directory && !h.flags.encrypted && isPageImage(h.name))
      .map((h) => h.name)
      .sort(natural)

    return {
      pageCount: pages.length,
      getPage: async (i) => {
        const name = pages[i]
        // the generator has to be consumed for the extraction to actually happen
        for (const _ of extractor.extract({ files: [name] }).files) void _
        const file = join(tmp, name)
        const data = await fs.readFile(file)
        await fs.rm(file, { force: true })
        return { data, mime: mimeFor(name) }
      },
      close: () => fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
    }
  } catch (err) {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
    throw err
  }
}

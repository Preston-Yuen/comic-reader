import { extname, isAbsolute } from 'path'

export const natural = (a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

const IMG = /\.(jpe?g|png|webp|gif)$/i

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}
export const mimeFor = (name) => MIME[extname(name).toLowerCase()] || 'image/jpeg'

// a real page image: right extension, not macOS junk, no path tricks
export function isPageImage(name) {
  if (!IMG.test(name)) return false
  if (name.startsWith('__MACOSX/')) return false
  const base = name.split(/[\\/]/).pop()
  if (base.startsWith('._')) return false
  if (isAbsolute(name) || /(^|[\\/])\.\.([\\/]|$)/.test(name)) return false
  return true
}

import { fail } from './encoding'

export const WORKSHOP_COVER_FILE = 'workshop-cover.png'
export const WORKSHOP_COVER_MAX_BYTES = 1024 * 1024
export const WORKSHOP_COVER_MAX_DIMENSION = 4096
export const WORKSHOP_COVER_THUMB_FILE = 'workshop-cover-thumb.png'
export const WORKSHOP_COVER_THUMB_MAX_BYTES = 64 * 1024
export const WORKSHOP_COVER_THUMB_MAX_DIMENSION = 480

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10]
const bitDepths = [[1, 2, 4, 8, 16], [], [8, 16], [1, 2, 4, 8], [8, 16], [], [8, 16]]
const ihdr = 0x49484452
const idat = 0x49444154
const iend = 0x49454e44

/** Check the bounded PNG structure without decoding pixels or executing author code. */
export function validateWorkshopCover(bytes: Uint8Array): void {
  if (bytes.length > WORKSHOP_COVER_MAX_BYTES)
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} must be at most 1 MiB`)
  if (bytes.length < 33 || pngSignature.some((byte, index) => bytes[index] !== byte))
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} must be a PNG`)

  const png = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (png.getUint32(8) !== 13 || png.getUint32(12) !== ihdr)
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} must start with a PNG IHDR chunk`)
  const width = png.getUint32(16)
  const height = png.getUint32(20)
  if (!width || !height || width > WORKSHOP_COVER_MAX_DIMENSION || height > WORKSHOP_COVER_MAX_DIMENSION)
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} dimensions must be between 1 and 4096 pixels`)
  if (!bitDepths[bytes[25]]?.includes(bytes[24]) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1)
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} has an invalid PNG header`)

  let hasImageData = false
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = png.getUint32(offset)
    const type = png.getUint32(offset + 4)
    offset += 12 + length
    if (offset > bytes.length || type === ihdr) break
    if (type === idat && length > 0) hasImageData = true
    if (type === iend) {
      if (hasImageData && length === 0 && offset === bytes.length) return
      break
    }
  }
  fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} has incomplete PNG image data`)
}

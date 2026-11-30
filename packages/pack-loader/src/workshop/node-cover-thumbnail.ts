import { crc32 } from 'node:zlib'
import { zlibSync } from 'fflate'
import { WORKSHOP_COVER_THUMB_FILE, WORKSHOP_COVER_THUMB_MAX_BYTES, WORKSHOP_COVER_THUMB_MAX_DIMENSION } from './cover'
import { fail } from './encoding'
import { readWorkshopCoverRaster } from './node-cover'

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function fit(width: number, height: number, limit: number) {
  const scale = Math.min(1, limit / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const samplePosition = (position: number, source: number, output: number) =>
  Math.floor(((position + 0.5) * source) / output)

function chunk(type: string, bytes: Uint8Array) {
  const result = Buffer.allocUnsafe(12 + bytes.length)
  result.writeUInt32BE(bytes.length, 0)
  result.write(type, 4, 4, 'ascii')
  result.set(bytes, 8)
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4)
  return result
}

function encodeThumbnail(source: Buffer, from: ReturnType<typeof fit>, to: ReturnType<typeof fit>) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(to.width)
  header.writeUInt32BE(to.height, 4)
  header[8] = 8
  header[9] = 6 // RGBA
  const stride = 1 + to.width * 4
  const rows = Buffer.allocUnsafe(stride * to.height)
  for (let y = 0; y < to.height; y++) {
    const row = y * stride
    rows[row] = 0
    const sourceRow = samplePosition(y, from.height, to.height) * from.width
    for (let x = 0; x < to.width; x++) {
      const pixel = 4 * (sourceRow + samplePosition(x, from.width, to.width))
      rows.writeUInt32BE(source.readUInt32BE(pixel), row + 1 + x * 4)
    }
  }
  // Use the same pinned JS compressor across platforms. The output has no ancillary metadata.
  return Buffer.concat([
    pngSignature,
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Derive a small RGBA PNG directly from the bounded original, preserving sampled alpha. */
export async function createWorkshopCoverThumbnail(input: Uint8Array): Promise<Buffer> {
  let base = { width: 0, height: 0 }
  let original = base
  let rgba = Buffer.alloc(0)
  await readWorkshopCoverRaster(input, ({ width, height, color, depth, palette, transparency }) => {
    original = { width, height }
    base = fit(width, height, WORKSHOP_COVER_THUMB_MAX_DIMENSION)
    rgba = Buffer.alloc(base.width * base.height * 4)
    const sourceColumns = Array.from({ length: base.width }, (_, x) => samplePosition(x, width, base.width))
    const outputRows = new Int16Array(height).fill(-1)
    for (let y = 0; y < base.height; y++) outputRows[samplePosition(y, height, base.height)] = y
    const maxSample = 2 ** depth - 1
    const byte = (value: number) => Math.round((255 * value) / maxSample)
    const read = (row: Buffer, index: number) => {
      if (depth === 16) return row.readUInt16BE(index * 2)
      if (depth === 8) return row[index]
      const bit = index * depth
      return (row[bit >> 3] >> (8 - depth - (bit % 8))) & maxSample
    }
    const sampleCount = [1, 0, 3, 1, 2, 0, 4][color]
    const transparentRed = color !== 3 ? transparency?.readUInt16BE(0) : undefined
    const transparentGreen = color === 2 ? transparency?.readUInt16BE(2) : undefined
    const transparentBlue = color === 2 ? transparency?.readUInt16BE(4) : undefined

    return (pass, row, pixels) => {
      const y = outputRows[pass.y + row * pass.dy]
      if (y < 0) return
      for (let x = 0; x < sourceColumns.length; x++) {
        const offset = sourceColumns[x] - pass.x
        if (offset < 0 || offset % pass.dx) continue
        const sample = (offset / pass.dx) * sampleCount
        const target = (y * base.width + x) * 4
        const first = read(pixels, sample)
        if (color === 3) {
          const rgb = first * 3
          rgba[target] = palette![rgb]
          rgba[target + 1] = palette![rgb + 1]
          rgba[target + 2] = palette![rgb + 2]
          rgba[target + 3] = transparency?.[first] ?? 255
        } else if (color === 0 || color === 4) {
          rgba.fill(byte(first), target, target + 3)
          rgba[target + 3] = color === 4 ? byte(read(pixels, sample + 1)) : first === transparentRed ? 0 : 255
        } else {
          const green = read(pixels, sample + 1)
          const blue = read(pixels, sample + 2)
          rgba[target] = byte(first)
          rgba[target + 1] = byte(green)
          rgba[target + 2] = byte(blue)
          rgba[target + 3] =
            color === 6
              ? byte(read(pixels, sample + 3))
              : first === transparentRed && green === transparentGreen && blue === transparentBlue
                ? 0
                : 255
        }
      }
    }
  })

  // A 1 × 1 RGBA PNG always fits. Reduce dimensions until even high-entropy images fit.
  let limit = Math.max(base.width, base.height)
  for (;;) {
    const bytes = encodeThumbnail(rgba, base, fit(original.width, original.height, limit))
    if (bytes.length <= WORKSHOP_COVER_THUMB_MAX_BYTES) return bytes
    limit = Math.max(1, Math.floor((limit * 3) / 4))
  }
}

/** Require the exact thumbnail generated from the original release image. */
export async function validateWorkshopCoverThumbnail(thumb: Buffer, original: Buffer): Promise<void> {
  const invalid = () =>
    fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_THUMB_FILE} must fit its original and the 480 px / 64 KiB limits`)
  if (thumb.length < 33 || thumb.length > WORKSHOP_COVER_THUMB_MAX_BYTES) invalid()
  const width = thumb.readUInt32BE(16)
  const height = thumb.readUInt32BE(20)
  const limit = Math.max(width, height)
  const expected = fit(original.readUInt32BE(16), original.readUInt32BE(20), limit)
  if (!limit || limit > WORKSHOP_COVER_THUMB_MAX_DIMENSION || width !== expected.width || height !== expected.height)
    invalid()
  if (!thumb.equals(await createWorkshopCoverThumbnail(original)))
    fail(
      'WORKSHOP_COVER_INVALID',
      `${WORKSHOP_COVER_THUMB_FILE} does not match the thumbnail generated from the original`,
    )
}

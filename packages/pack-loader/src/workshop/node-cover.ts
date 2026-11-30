import { crc32, createInflate } from 'node:zlib'
import { WORKSHOP_COVER_FILE, validateWorkshopCover } from './cover'
import { fail, WorkshopError } from './encoding'

const invalid = (detail: string): never => fail('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_FILE} ${detail}`)

/** Check actual directory entries, including on filesystems that resolve case aliases. */
export function hasExactWorkshopCoverFile(names: readonly string[]): boolean {
  if (names.some(name => name !== WORKSHOP_COVER_FILE && name.toLowerCase() === WORKSHOP_COVER_FILE))
    invalid('must use the exact lowercase filename')
  return names.includes(WORKSHOP_COVER_FILE)
}

const channels = [1, 0, 3, 1, 2, 0, 4]
const adam7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
]

function readChunks(png: Buffer, color: number, depth: number) {
  const compressed = Buffer.allocUnsafe(png.length)
  let imageLength = 0
  let paletteSize = 0
  let seenIdat = false
  let afterIdat = false
  // The shared structure check has already verified offsets and chunk bounds.
  for (let offset = 8; offset < png.length;) {
    const dataStart = offset + 8
    const dataEnd = dataStart + png.readUInt32BE(offset)
    const type = png.toString('latin1', offset + 4, dataStart)
    if (
      !/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) ||
      crc32(png.subarray(offset + 4, dataEnd)) !== png.readUInt32BE(dataEnd)
    )
      invalid('has an invalid PNG chunk or checksum')
    offset = dataEnd + 4
    if (type === 'IDAT') {
      if (afterIdat || (color === 3 && !paletteSize)) invalid('has invalid PNG image data order')
      imageLength += png.copy(compressed, imageLength, dataStart, dataEnd)
      seenIdat = true
      continue
    }
    afterIdat ||= seenIdat
    if (type === 'PLTE') {
      const size = (dataEnd - dataStart) / 3
      if (
        paletteSize ||
        afterIdat ||
        color === 0 ||
        color === 4 ||
        !Number.isInteger(size) ||
        size < 1 ||
        size > (color === 3 ? 2 ** depth : 256)
      )
        invalid('has an invalid PNG palette')
      paletteSize = size
    } else if (/^[A-Z]/.test(type) && type !== 'IHDR' && type !== 'IEND') {
      invalid('has an unknown critical PNG chunk')
    } else if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') {
      invalid('must be a static PNG')
    }
  }
  return { compressed: compressed.subarray(0, imageLength), paletteSize }
}

function predictor(filter: number, left: number, above: number, corner: number): number {
  switch (filter) {
    case 1:
      return left
    case 2:
      return above
    case 3:
      return (left + above) >> 1
    case 4: {
      const leftDistance = Math.abs(above - corner)
      const aboveDistance = Math.abs(left - corner)
      const cornerDistance = Math.abs(left + above - 2 * corner)
      if (leftDistance <= aboveDistance && leftDistance <= cornerDistance) return left
      return aboveDistance <= cornerDistance ? above : corner
    }
    default:
      return 0
  }
}

/** Verify checksums and raster data without retaining the inflated image in memory. */
export async function validateWorkshopCoverPixels(input: Uint8Array): Promise<void> {
  validateWorkshopCover(input)
  const png = Buffer.from(input.buffer, input.byteOffset, input.byteLength)
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const depth = png[24]
  const color = png[25]
  const bitsPerPixel = depth * channels[color]
  const passes = (png[28] ? adam7 : [[0, 0, 1, 1]])
    .map(([x, y, dx, dy]) => ({ width: Math.ceil((width - x) / dx), height: Math.ceil((height - y) / dy) }))
    .filter(pass => pass.width > 0 && pass.height > 0)
    .map(pass => ({ ...pass, rowBytes: Math.ceil((pass.width * bitsPerPixel) / 8) }))
  const { compressed, paletteSize } = readChunks(png, color, depth)
  const raster = createInflate()
  raster.end(compressed)

  let passIndex = 0
  let row = 0
  let column = -1 // Each scanline starts with its filter byte.
  let filter = 0
  const paletteMask = 2 ** depth - 1
  // Only partial palettes require reversing filters to check their indices.
  const indexedRowBytes = color === 3 && paletteSize <= paletteMask ? Math.ceil((width * depth) / 8) : 0
  let previous = Buffer.alloc(indexedRowBytes)
  let current = Buffer.alloc(indexedRowBytes)

  try {
    for await (const bytes of raster) {
      for (let offset = 0; offset < bytes.length;) {
        const pass = passes[passIndex]
        if (!pass) invalid('has more PNG image data than its dimensions allow')
        if (column === -1) {
          filter = bytes[offset++]
          if (filter > 4) invalid('has an invalid PNG scanline filter')
          column = 0
        }
        const segment = Math.min(bytes.length - offset, pass.rowBytes - column)
        if (indexedRowBytes) {
          for (let index = 0; index < segment; index++) {
            const position = column + index
            const left = position ? current[position - 1] : 0
            const corner = position ? previous[position - 1] : 0
            current[position] = bytes[offset + index] + predictor(filter, left, previous[position], corner)
            const sampleEnd = Math.min((position + 1) * 8, pass.width * depth)
            for (let bit = position * 8; bit < sampleEnd; bit += depth)
              if (((current[position] >> (8 - depth - (bit % 8))) & paletteMask) >= paletteSize)
                invalid('uses a PNG palette index without a color')
          }
        }
        offset += segment
        column += segment
        if (column !== pass.rowBytes) continue
        column = -1
        const completed = current
        current = previous
        previous = completed
        if (++row === pass.height) {
          passIndex++
          row = 0
          previous.fill(0)
        }
      }
    }
  } catch (error) {
    if (error instanceof WorkshopError) throw error
    invalid('has invalid compressed PNG image data')
  } finally {
    raster.destroy()
  }
  if (passIndex !== passes.length || raster.bytesWritten !== compressed.length)
    invalid('has incomplete or trailing PNG image data')
}

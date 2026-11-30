import { crc32, deflateSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { hasExactWorkshopCoverFile, validateWorkshopCoverPixels } from '../node'
import { WORKSHOP_COVER_FILE, validateWorkshopCover } from '../workshop'

function chunk(type: string, payload: Buffer) {
  const result = Buffer.alloc(payload.length + 12)
  result.writeUInt32BE(payload.length)
  result.write(type, 4)
  payload.copy(result, 8)
  result.writeUInt32BE(crc32(result.subarray(4, result.length - 4)), result.length - 4)
  return result
}

function png(compressed: Buffer, { width = 1, height = 1, depth = 8, color = 6, interlace = 0, palette = false } = {}) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header[8] = depth
  header[9] = color
  header[12] = interlace
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    ...(palette ? [chunk('PLTE', Buffer.from([0, 0, 0]))] : []),
    chunk('IDAT', compressed.subarray(0, 2)),
    chunk('IDAT', compressed.subarray(2)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

it('validates regular, interlaced, and indexed scanlines across inflater chunks', async () => {
  await expect(
    validateWorkshopCoverPixels(png(deflateSync(Buffer.alloc(1 + 4096 * 4)), { width: 4096 })),
  ).resolves.toBeUndefined()
  await expect(
    validateWorkshopCoverPixels(png(deflateSync(Buffer.alloc(5)), { interlace: 1 })),
  ).resolves.toBeUndefined()
  await expect(
    validateWorkshopCoverPixels(png(deflateSync(Buffer.from([4, 0])), { color: 3, depth: 1, palette: true })),
  ).resolves.toBeUndefined()
  await expect(
    validateWorkshopCoverPixels(png(deflateSync(Buffer.from([0, 128])), { color: 3, depth: 1, palette: true })),
  ).rejects.toThrow('palette index')
})

it('rejects invalid checksums, compressed data, filters, and scanline lengths despite valid PNG structure', async () => {
  const compressed = deflateSync(Buffer.alloc(5))
  const badCrc = png(compressed)
  badCrc[badCrc.length - 1] ^= 1
  for (const [image, reason] of [
    [badCrc, 'checksum'],
    [png(Buffer.from('invalid zlib stream')), 'compressed PNG image data'],
    [png(deflateSync(Buffer.from([5, 0, 0, 0, 255]))), 'scanline filter'],
    [png(deflateSync(Buffer.alloc(4))), 'incomplete'],
    [png(deflateSync(Buffer.alloc(256 * 1024))), 'more PNG image data'],
    [png(Buffer.concat([compressed, Buffer.from([0])])), 'trailing'],
  ] as const) {
    expect(() => validateWorkshopCover(image)).not.toThrow()
    await expect(validateWorkshopCoverPixels(image)).rejects.toThrow(reason)
  }
})

it('requires the exact canonical filename and rejects case aliases', () => {
  expect(hasExactWorkshopCoverFile([])).toBe(false)
  expect(hasExactWorkshopCoverFile([WORKSHOP_COVER_FILE])).toBe(true)
  expect(() => hasExactWorkshopCoverFile([WORKSHOP_COVER_FILE.toUpperCase()])).toThrow('exact lowercase filename')
  expect(() => hasExactWorkshopCoverFile([WORKSHOP_COVER_FILE, WORKSHOP_COVER_FILE.toUpperCase()])).toThrow(
    'exact lowercase filename',
  )
})

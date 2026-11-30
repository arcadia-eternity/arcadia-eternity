import { crc32, deflateSync } from 'node:zlib'

// A 1 × 1 RGBA PNG with a single opaque pixel.
export const workshopCover = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNQWXHgPwAFDAKMG4yJbAAAAABJRU5ErkJggg==',
  'base64',
)

// Valid chunk boundaries and CRCs, but a filter byte outside the PNG range.
const idat = Buffer.concat([Buffer.from('IDAT'), deflateSync(Buffer.from([5, 0, 0, 0, 255]))])
const length = Buffer.alloc(4)
length.writeUInt32BE(idat.length - 4)
const checksum = Buffer.alloc(4)
checksum.writeUInt32BE(crc32(idat))
export const invalidWorkshopCover = Buffer.concat([
  workshopCover.subarray(0, 33),
  length,
  idat,
  checksum,
  workshopCover.subarray(-12),
])

export const unrelatedWorkshopCover = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

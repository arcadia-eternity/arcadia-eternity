import type { StoreBackend } from 'upm'

const storeName = 'arcadia-upm'
const concurrency = 12

export async function createOpfsBackend(): Promise<StoreBackend | undefined> {
  const root = await openStore()
  if (!root) return undefined

  const directories = new Map<string, Promise<FileSystemDirectoryHandle>>()
  const location = async (key: string) => {
    const separator = key.indexOf('/')
    if (separator < 1) throw new Error('UPM store key is invalid')
    const directoryName = key.slice(0, separator)
    const fileName = key.slice(separator + 1)
    let directory = directories.get(directoryName)
    if (!directory) {
      directory = root.getDirectoryHandle(directoryName, { create: true })
      directories.set(directoryName, directory)
    }
    return { directory: await directory, fileName }
  }
  const read = async (key: string) => {
    const { directory, fileName } = await location(key)
    try {
      const file = await (await directory.getFileHandle(fileName)).getFile()
      return new Uint8Array(await file.arrayBuffer())
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return undefined
      throw error
    }
  }
  const write = async (key: string, value: Uint8Array) => {
    const { directory, fileName } = await location(key)
    const handle = await directory.getFileHandle(fileName, { create: true })
    const output = await handle.createWritable()
    await output.write(value as FileSystemWriteChunkType)
    await output.close()
  }
  const writable = typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype

  return {
    concurrency,
    get: read,
    getMany: keys => Promise.all(keys.map(read)),
    ...(writable && { set: write }),
  }
}

async function openStore() {
  try {
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(storeName, { create: true })
  } catch {
    return undefined
  }
}

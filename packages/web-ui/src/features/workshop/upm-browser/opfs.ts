import type { StoreBackend } from 'upm'

const storeName = 'arcadia-upm'
const concurrency = 12

export async function createOpfsBackend(): Promise<StoreBackend | undefined> {
  const root = await openStore()
  if (!root) return undefined

  const directories = new Map<string, Promise<FileSystemDirectoryHandle>>()
  const directory = (path: string): Promise<FileSystemDirectoryHandle> => {
    const existing = directories.get(path)
    if (existing) return existing

    const separator = path.lastIndexOf('/')
    const parentPath = separator < 0 ? '' : path.slice(0, separator)
    const name = separator < 0 ? path : path.slice(separator + 1)
    const parent = parentPath ? directory(parentPath) : Promise.resolve(root)
    const result = parent.then(parentDirectory => parentDirectory.getDirectoryHandle(name, { create: true }))
    directories.set(path, result)
    return result
  }
  const location = async (key: string) => {
    const segments = key.split('/')
    if (segments.length < 2 || segments.some(segment => !segment || segment === '.' || segment === '..'))
      throw new Error('UPM store key is invalid')
    const fileName = segments.pop()!
    const directoryPath = segments.join('/')
    return { directory: await directory(directoryPath), fileName }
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

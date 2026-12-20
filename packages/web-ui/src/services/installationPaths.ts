// Toy filters both extensionless files and .tgz archives before serving the ZIP.
export function archiveName(hash: string, toy: boolean) {
  return hash + (toy ? '.bin' : '.tgz')
}

export function packAssetPath(hash: string, toy: boolean) {
  return 'pack-assets/' + hash + (toy ? '.bin' : '')
}

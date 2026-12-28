// Toy filters both extensionless files and .tgz archives before serving the ZIP.
export function archiveName(hash: string, toy: boolean) {
  return hash + (toy ? '.bin' : '.tgz')
}

// Expedition and official releases may pin different versions of the same package.
export function bundledArchiveKey(namespace: string, integrity: string) {
  return namespace + ':' + integrity
}

export function packAssetPath(hash: string, toy: boolean) {
  return 'pack-assets/' + hash + (toy ? '.bin' : '')
}

export function releaseName(digest?: string) {
  return digest ? 'release-' + digest + '.json' : 'release.json'
}

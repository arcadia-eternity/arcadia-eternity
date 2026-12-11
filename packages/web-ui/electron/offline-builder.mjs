import { access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import pkg from '../package.json' with { type: 'json' }

const media = new URL('../dist/.official-media/', import.meta.url)
await access(new URL('index.json', media))
const artifactName = 'Arcadia-Eternity-Offline-${version}-${os}-${arch}.${ext}'
const base = pkg.build

export default {
  ...base,
  publish: null,
  directories: { output: 'release-offline' },
  extraResources: [...base.extraResources, { from: fileURLToPath(media), to: 'official-media' }],
  mac: { ...base.mac, artifactName },
  win: { ...base.win, artifactName },
  nsis: { differentialPackage: false },
  linux: { ...base.linux, artifactName },
}

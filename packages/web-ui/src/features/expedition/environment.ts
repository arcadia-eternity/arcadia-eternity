import { readExpeditionPacks } from '@arcadia-eternity/pack-loader/browser-install'
import { assembleBrowserInstallation } from '@/features/workshop/browserInstall'
import { baseLocation, baseName, packageManifest, packageReader } from '@/features/workshop/upm-browser/npmLock'
import { acquireInstallation } from '@/services/browserWorkshopLibrary'
import { readWebInstallation, usesWebInstallation } from '@/services/webInstallation'
import { readPreparedWebCatalog } from '@/services/preparedWebEnvironment'

export async function acquireExpedition() {
  const [base, packs] = await Promise.all([
    usesWebInstallation ? readWebInstallation() : undefined,
    readExpeditionPacks(),
  ])
  const catalog = base ? base.catalog : await readPreparedWebCatalog()
  const packages = new Map(
    packs.map(({ name, files, resolved, integrity }) => {
      const location = 'node_modules/' + name
      return [
        location,
        {
          location,
          manifest: packageManifest(files.get('package.json')),
          resolved,
          integrity,
          dependencies: { [baseName]: baseLocation },
          ...packageReader(files),
        },
      ]
    }),
  )
  const { info, material } = await assembleBrowserInstallation(
    base ? undefined : catalog,
    {
      base,
      root: { name: 'expedition', version: '1.0.0' },
      packages,
      graph: [
        ...(catalog.packages ?? []),
        ...packs.map(({ name, version, resolved }) => ({ name, version, resolved })),
      ],
    },
    {
      id: 'expedition',
      name: '阿卡迪亚远征',
      direct: packs.map(pack => pack.name),
      shipped: true,
      rules: { schemaVersion: 2, mechanics: { combineMultihitPower: false, individualValues: { max: 31 } } },
    },
  )
  return acquireInstallation(info, material)
}

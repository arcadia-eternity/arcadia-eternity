/** A plain workshop index served from memory. Git projects resolve from `https://github.com/test/<n>`. */
export async function createWorkshopFixture(
  packages: { name: string; source?: 'npm' | 'git'; kind?: 'package' | 'environment' }[],
  revocations: { name: string; version: string; reason: string }[] = [],
  registry = 'official',
) {
  const now = Date.now()
  const iso = (ms: number) => new Date(ms).toISOString()
  const site = `https://${registry}.workshop.test/`
  const index = new TextEncoder().encode(
    JSON.stringify({
      type: 'index',
      spec: 2,
      registry,
      generatedAt: iso(now),
      projects: packages.map((pkg, i) => ({
        id: `project-${i}`,
        kind: pkg.kind ?? 'package',
        name: pkg.name,
        source: pkg.source === 'git' ? { type: 'git', url: `https://github.com/test/project-${i}` } : { type: 'npm' },
        title: pkg.name,
        summary: '',
        authors: ['test'],
        tags: [],
        official: false,
        featured: false,
      })),
      revocations: revocations.map(item => ({ ...item, revokedAt: iso(now) })),
    }),
  )
  let online = true
  return {
    site,
    sites: [site],
    fetch: async (url: string) => {
      if (!online) throw new Error('offline')
      return url === site + 'index.json' ? index : null
    },
    setOnline: (value: boolean) => void (online = value),
  }
}

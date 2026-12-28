import { expect } from 'playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function expectProductionRequests(root: string, origin: string, requests: string[]) {
  for (const url of new Set(requests)) {
    expect(url).not.toMatch(/\/src\/|\/node_modules\/|\.ts(?:[?#]|$)/)
    if (!/\.tgz(?:[?#]|$)/.test(url)) continue
    // Room contents arrive through the server catalog. Only the site's own bundled archives may be fetched.
    const { pathname } = new URL(url)
    expect(url).toBe(origin + pathname)
    expect(pathname).toMatch(/^\/(?:official-content|bundled-packs)\/[a-f0-9]{64}\.tgz$/)
    const bytes = await readFile(join(root, 'dist/web', pathname))
    const digest = createHash('sha256').update(bytes).digest('hex')
    expect(pathname.endsWith('/' + digest + '.tgz')).toBe(true)
  }
}

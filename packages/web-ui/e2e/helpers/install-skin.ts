import { describePresentationFile, type SkinRelease } from '@arcadia-eternity/schema'
import { gzipSync } from 'node:zlib'
import { packTar } from 'modern-tar'
import { expect, type Page } from 'playwright/test'

type Fixture = { id: string; file: string; mime: string; bytes: Buffer }
export async function skinArchive(pack: SkinRelease, files: Fixture[] = []) {
  const { name, version, license } = pack
  const manifest = { name, version, license, arcadiaSkins: 'skins.json' }
  const resources = [
    ...pack.resources,
    ...files.map(({ id, file, mime, bytes }) => describePresentationFile(id, 'assets/' + file, mime, bytes)),
  ]
  const entries = [
    { file: 'package.json', bytes: Buffer.from(JSON.stringify(manifest)) },
    { file: 'skins.json', bytes: Buffer.from(JSON.stringify({ ...pack, resources })) },
    ...files.map(({ file, bytes }) => ({ file: 'assets/' + file, bytes })),
  ]
  return gzipSync(
    await packTar(
      entries.map(({ file, bytes }) => ({ header: { name: 'package/' + file, size: bytes.length }, body: bytes })),
    ),
  )
}

export async function installSkin(page: Page, source: SkinRelease, files: Fixture[] = []) {
  await page.goto('/workshop?skins=1')
  await page
    .locator('.studio input[type=file]')
    .first()
    .setInputFiles({
      name: 'skins.tgz',
      mimeType: 'application/gzip',
      buffer: await skinArchive(source, files),
    })
  await expect(page.locator('.studio article strong').filter({ hasText: source.name })).toBeVisible()
}

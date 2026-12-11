import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  advanceDesktopMirrorIndex,
  desktopMirrorBase,
  desktopMirrorIndexFile,
  desktopMirrorIndexFormat,
  desktopMirrorVersionPath,
  readDesktopMirrorIndex,
} from '../packages/web-ui/src/config/desktopReleaseMirror.ts'
import { releaseVersion } from './merge-desktop-release-manifests.mjs'

const run = promisify(execFile)
const conflict = error => /\b(PreconditionFailed|ConditionalRequestConflict|412|409)\b/.test(error.stderr ?? '')
const missing = error => /\b(NoSuchKey|NotFound|404)\b/.test(error.stderr ?? '')
const cacheImmutable = 'public, max-age=31536000, immutable'

async function uploadAsset({ file, hash, size, key, s3, contentType }) {
  const md5 = createHash('md5')
  const sha512 = createHash('sha512')
  for await (const chunk of createReadStream(file)) {
    md5.update(chunk)
    sha512.update(chunk)
  }
  if (sha512.digest('base64') !== hash) throw new Error(`Desktop asset differs from verified inventory: ${file}`)
  try {
    await s3('put-object', key, [
      '--body',
      file,
      '--content-md5',
      md5.digest('base64'),
      '--metadata',
      JSON.stringify({ sha512: hash }),
      '--cache-control',
      cacheImmutable,
      '--content-type',
      contentType,
      '--if-none-match',
      '*',
    ])
  } catch (error) {
    if (!conflict(error)) throw error
    const old = await s3('head-object', key)
    if (old.ContentLength !== size || old.Metadata?.sha512 !== hash)
      throw new Error(`Existing R2 release object differs from verified inventory: ${key}`)
  }
}

async function verifyPublicAsset(url, size) {
  const range = url.endsWith('.exe') || url.endsWith('.AppImage')
  const response = await fetch(url, {
    method: range ? 'GET' : 'HEAD',
    headers: { 'Accept-Encoding': 'identity', ...(range ? { Range: 'bytes=0-0' } : {}) },
    signal: AbortSignal.timeout(20000),
  })
  await response.body?.cancel()
  const expected = range
    ? response.status === 206 && response.headers.get('content-range') === `bytes 0-0/${size}`
    : response.ok && response.headers.get('content-length') === String(size)
  if (!expected) throw new Error(`Public R2 asset size or range response did not match (${response.status}): ${url}`)
}

async function publishIndex(s3, key, version, preview) {
  const directory = await mkdtemp(join(tmpdir(), 'arcadia-desktop-release-'))
  const file = join(directory, desktopMirrorIndexFile)
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const object = await s3('get-object', key, [file]).catch(error => {
        if (!missing(error)) throw error
        return undefined
      })
      const index = object
        ? readDesktopMirrorIndex(JSON.parse(await readFile(file, 'utf8')))
        : { format: desktopMirrorIndexFormat, stable: null, preview: null }
      const next = advanceDesktopMirrorIndex(index, version, preview)
      if (next === index) return
      await writeFile(file, JSON.stringify(next) + '\n')
      try {
        await s3('put-object', key, [
          '--body',
          file,
          '--cache-control',
          'no-store',
          '--content-type',
          'application/json',
          ...(object ? ['--if-match', object.ETag] : ['--if-none-match', '*']),
        ])
        return
      } catch (error) {
        if (!conflict(error) || attempt === 4) throw error
      }
    }
  } finally {
    await rm(directory, { force: true, recursive: true })
  }
}

const [directory, requestedVersion, previewFlag] = process.argv.slice(2)
if (!directory || !requestedVersion || !['true', 'false'].includes(previewFlag) || process.argv.length !== 5)
  throw new Error('Usage: publish-desktop-r2.mjs <verified-assets> <version> <prerelease:true|false>')
const version = releaseVersion(requestedVersion)
const publicBase = desktopMirrorBase(process.env.DESKTOP_R2_PUBLIC_URL)
const endpoint = desktopMirrorBase(process.env.DESKTOP_R2_ENDPOINT)
const bucket = process.env.DESKTOP_R2_BUCKET
if (!publicBase || !endpoint || !bucket || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY)
  throw new Error('Missing desktop R2 bucket, public URL, S3 endpoint, or upload credentials')
const endpointUrl = new URL(endpoint)
if (!endpointUrl.host.endsWith('.r2.cloudflarestorage.com') || endpointUrl.pathname !== '/')
  throw new Error('Expected the Cloudflare R2 S3 API endpoint')
const prefix = decodeURIComponent(new URL(publicBase).pathname).replace(/^\/+|\/+$/g, '')
const objectKey = (...parts) => [prefix, ...parts].filter(Boolean).join('/')
async function s3(command, key, args = []) {
  const { stdout } = await run(
    'aws',
    [
      's3api',
      command,
      '--endpoint-url',
      endpoint,
      '--region',
      'auto',
      '--no-cli-pager',
      '--output',
      'json',
      '--bucket',
      bucket,
      '--key',
      key,
      ...args,
    ],
    { env: { ...process.env, AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required' } },
  )
  return stdout.trim() ? JSON.parse(stdout) : undefined
}

const provenanceName = 'desktop-release-provenance.json'
const provenanceBytes = await readFile(join(directory, provenanceName))
const provenance = JSON.parse(provenanceBytes)
if (provenance.format !== 'arcadia.desktop-release/1' || provenance.version !== version || !provenance.files?.length)
  throw new Error('Desktop R2 upload requires the verified release inventory for this version')
const assets = [
  ...provenance.files,
  {
    name: provenanceName,
    size: provenanceBytes.byteLength,
    sha512: createHash('sha512').update(provenanceBytes).digest('base64'),
  },
]
for (const { name, size, sha512 } of assets) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]+$/.test(name)) throw new Error('Invalid desktop release asset name')
  const file = join(directory, name)
  if ((await stat(file)).size !== size) throw new Error(`Desktop asset differs from verified inventory: ${file}`)
  const contentType = name.endsWith('.json')
    ? 'application/json'
    : name.endsWith('.yml')
      ? 'text/yaml'
      : 'application/octet-stream'
  await uploadAsset({ file, hash: sha512, size, key: objectKey(`v${version}`, name), s3, contentType })
  await verifyPublicAsset(`${publicBase}/${desktopMirrorVersionPath(version)}/${name}`, size)
  console.log(`Verified public R2 asset ${name}`)
}
await publishIndex(s3, objectKey(desktopMirrorIndexFile), version, previewFlag === 'true')
const indexResponse = await fetch(`${publicBase}/${desktopMirrorIndexFile}`, {
  cache: 'no-store',
  signal: AbortSignal.timeout(15000),
})
if (!indexResponse.ok) throw new Error(`Public R2 release index returned ${indexResponse.status}`)
const publicIndex = readDesktopMirrorIndex(await indexResponse.json())
if (advanceDesktopMirrorIndex(publicIndex, version, previewFlag === 'true') !== publicIndex)
  throw new Error('Public R2 release index is stale')

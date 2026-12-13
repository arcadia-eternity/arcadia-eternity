import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const run = promisify(execFile)
const conflict = error => /\b(PreconditionFailed|ConditionalRequestConflict|412|409)\b/.test(error.stderr ?? '')
const missing = error => /\b(NoSuchKey|NotFound|404)\b/.test(error.stderr ?? '')
const cacheImmutable = 'public, max-age=31536000, immutable'

async function uploadAsset({ file, sha512, md5, size, key, s3, contentType }) {
  try {
    await s3('put-object', key, [
      '--body',
      file,
      '--content-md5',
      md5,
      '--metadata',
      JSON.stringify({ sha512 }),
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
    if (old.ContentLength !== size || old.Metadata?.sha512 !== sha512)
      throw new Error(`Existing R2 release object differs from verified inventory: ${key}`, { cause: error })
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

async function publishIndex(s3, key, version, preview, mirror) {
  const { advanceDesktopMirrorIndex, desktopMirrorIndexFile, desktopMirrorIndexFormat, readDesktopMirrorIndex } = mirror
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

export async function desktopR2Publisher() {
  const mirror = await import(pathToFileURL(resolve('packages/web-ui/src/config/desktopReleaseMirror.ts')).href)
  const {
    advanceDesktopMirrorIndex,
    desktopMirrorBase,
    desktopMirrorIndexFile,
    desktopMirrorVersionPath,
    readDesktopMirrorIndex,
  } = mirror
  const publicBase = desktopMirrorBase(process.env.DESKTOP_R2_PUBLIC_URL)
  const endpoint = desktopMirrorBase(process.env.DESKTOP_R2_ENDPOINT)
  const bucket = process.env.DESKTOP_R2_BUCKET
  if (!publicBase || !endpoint || !bucket || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY)
    throw new Error('Missing desktop R2 bucket, public URL, S3 endpoint, or upload credentials')
  const endpointUrl = new URL(endpoint)
  if (!endpointUrl.host.endsWith('.r2.cloudflarestorage.com') || endpointUrl.pathname !== '/')
    throw new Error('Expected the Cloudflare R2 S3 API endpoint')
  const prefix = decodeURIComponent(new URL(publicBase).pathname).replace(/^\/+|\/+$/g, '')
  const key = (...parts) => [prefix, ...parts].filter(Boolean).join('/')

  async function s3(command, object, args = []) {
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
        ...(object ? ['--key', object] : []),
        ...args,
      ],
      { env: { ...process.env, AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required' }, maxBuffer: 16 * 1024 * 1024 },
    )
    return stdout.trim() ? JSON.parse(stdout) : undefined
  }

  return {
    async list() {
      const root = prefix ? `${prefix}/` : ''
      const objects = await s3('list-objects-v2', null, ['--prefix', `${root}v`, '--query', 'Contents[].[Key,Size]'])
      return objects.map(([name, size]) => ({ key: name.slice(root.length), size }))
    },
    async index() {
      const directory = await mkdtemp(join(tmpdir(), 'arcadia-desktop-index-'))
      try {
        const file = join(directory, desktopMirrorIndexFile)
        await s3('get-object', key(desktopMirrorIndexFile), [file])
        return readDesktopMirrorIndex(JSON.parse(await readFile(file, 'utf8')))
      } finally {
        await rm(directory, { force: true, recursive: true })
      }
    },
    async remove(keys) {
      const Objects = keys.map(name => ({ Key: key(name) }))
      const result = await s3('delete-objects', null, ['--delete', JSON.stringify({ Objects })])
      if (result?.Errors?.length || result?.Deleted?.length !== Objects.length)
        throw new Error(`Incomplete R2 cleanup: ${JSON.stringify(result)}`)
    },
    async upload(version, directory, assets) {
      const path = desktopMirrorVersionPath(version)
      for (const asset of assets) {
        const contentType = asset.name.endsWith('.json')
          ? 'application/json'
          : asset.name.endsWith('.yml')
            ? 'text/yaml'
            : 'application/octet-stream'
        await uploadAsset({
          ...asset,
          file: join(directory, asset.name),
          key: key(`v${version}`, asset.name),
          s3,
          contentType,
        })
        await verifyPublicAsset(`${publicBase}/${path}/${asset.name}`, asset.size)
        console.log(`Verified public R2 asset ${asset.name}`)
      }
    },
    async activate(version, preview) {
      await publishIndex(s3, key(desktopMirrorIndexFile), version, preview, mirror)
      const response = await fetch(`${publicBase}/${desktopMirrorIndexFile}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error(`Public R2 release index returned ${response.status}`)
      const index = readDesktopMirrorIndex(await response.json())
      if (advanceDesktopMirrorIndex(index, version, preview) !== index)
        throw new Error('Public R2 release index is stale')
    },
  }
}

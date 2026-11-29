import { execFile, spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createGunzip } from 'node:zlib'

const exec = promisify(execFile)

export async function gitHttpsFixture(t, root, { sendPack, sendRefs } = {}) {
  const repos = join(root, 'repos')
  await mkdir(repos)
  const git = async (...args) => (await exec('git', args, { cwd: root, timeout: 15_000 })).stdout.trim()
  const cert = join(root, 'cert.pem')
  const key = join(root, 'key.pem')
  await exec('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '1',
    '-subj',
    '/CN=localhost',
    '-addext',
    'subjectAltName=IP:127.0.0.1',
    '-keyout',
    key,
    '-out',
    cert,
  ])
  const requests = []
  const archives = new Map()
  const server = createServer({ key: await readFile(key), cert: await readFile(cert) }, (req, res) => {
    const url = new URL(req.url, 'https://localhost')
    requests.push(url.pathname + url.search)
    const archive = archives.get(url.pathname)
    if (archive) {
      res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(archive)
      return
    }
    if (!/^\/test\/[a-z]+\.git\/(?:info\/refs|git-upload-pack)$/.test(url.pathname)) {
      res.writeHead(404).end()
      return
    }
    const backend = spawn('git', ['http-backend'], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: repos,
        GIT_HTTP_EXPORT_ALL: '1',
        PATH_INFO: url.pathname,
        REQUEST_METHOD: req.method,
        QUERY_STRING: url.search.slice(1),
        CONTENT_TYPE: req.headers['content-type'] ?? '',
        HTTP_GIT_PROTOCOL: req.headers['git-protocol'] ?? '',
      },
    })
    backend.stdin.on('error', () => {})
    const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(createGunzip()) : req
    body.on('error', () => backend.kill())
    body.pipe(backend.stdin)
    const chunks = []
    backend.stdout.on('data', chunk => chunks.push(chunk))
    backend.on('close', () => {
      const output = Buffer.concat(chunks)
      const split = output.indexOf('\r\n\r\n')
      if (split < 0) return res.writeHead(500).end()
      for (const header of output.subarray(0, split).toString().split('\r\n')) {
        const colon = header.indexOf(':')
        const name = header.slice(0, colon)
        const value = header.slice(colon + 1).trim()
        if (name === 'Status') res.statusCode = Number(value.split(' ')[0])
        else res.setHeader(name, value)
      }
      const body = output.subarray(split + 4)
      if (sendRefs && url.pathname.endsWith('/info/refs')) sendRefs(res, body)
      else if (sendPack && url.pathname.endsWith('/git-upload-pack')) sendPack(res, body)
      else res.end(body)
    })
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  })
  const origin = `https://127.0.0.1:${server.address().port}`
  const addRepo = async name => {
    const repo = join(root, name)
    const remote = join(repos, 'test', name + '.git')
    await mkdir(join(repos, 'test'), { recursive: true })
    await git('init', '--bare', '--initial-branch=main', remote)
    await git('init', '--initial-branch=main', repo)
    const publish = async version => {
      await git('-C', repo, 'add', '--all')
      await git(
        '-C',
        repo,
        '-c',
        'user.name=Workshop',
        '-c',
        'user.email=workshop@example.test',
        'commit',
        '-m',
        version,
      )
      await git('-C', repo, 'tag', 'v' + version)
      await git('-C', repo, 'push', remote, 'HEAD:refs/heads/main', `refs/tags/v${version}:refs/tags/v${version}`)
      return git('-C', repo, 'rev-parse', 'HEAD')
    }
    const archive = async commit =>
      (
        await exec('git', ['-C', repo, 'archive', '--format=tar.gz', '--prefix=package/', commit], {
          encoding: 'buffer',
          timeout: 15_000,
        })
      ).stdout
    return { repo, publish, archive, url: `${origin}/test/${name}.git` }
  }
  return { origin, cert, requests, archives, addRepo }
}

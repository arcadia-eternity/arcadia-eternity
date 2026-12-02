#!/usr/bin/env node
// npm invokes this executable inside the WebContainer. Its stdout is Git's machine protocol.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import git from 'isomorphic-git'
import http from 'isomorphic-git/http/node'

const commit = /^[a-f0-9]{40}$/

function publicRepo(remote) {
  const url = new URL(remote)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search)
    throw new Error('工坊需要公开 HTTPS Git 仓库')
  return url.href
}

async function refs(remote) {
  const url = publicRepo(remote)
  // npm runs ls-remote and clone in separate processes. Both must use the same advertised commits.
  const file = join(import.meta.dirname, createHash('sha256').update(url).digest('hex') + '.refs')
  if (!fs.existsSync(file)) {
    const list = await git.listServerRefs({ http, url, protocolVersion: 1, symrefs: true, peelTags: true })
    try {
      fs.writeFileSync(file, JSON.stringify(list), { flag: 'wx' })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

async function checkout(dir, url, sha) {
  if (!commit.test(sha)) throw new Error('无效的 Git 提交')
  const options = { fs, http, url: publicRepo(url), dir, ref: sha, singleBranch: true }
  try {
    await git.fetch({ ...options, depth: 1 })
  } catch (error) {
    if (error.code !== 'RemoteCapabilityError') throw error
    await git.fetch(options)
  }
  await git.checkout({ fs, dir, ref: sha })
  if (fs.existsSync(join(dir, '.gitmodules'))) throw new Error('网页工坊尚不支持 Git 子模块')
  if ((await git.resolveRef({ fs, dir, ref: 'HEAD' })) !== sha) throw new Error('工坊 Git 提交校验失败')
}

async function init(dir, url) {
  fs.mkdirSync(dir, { recursive: true })
  await git.init({ fs, dir })
  await git.addRemote({ fs, dir, remote: 'origin', url: publicRepo(url) })
}

async function clone(url, dir, sha) {
  await init(dir, url)
  await checkout(dir, url, sha)
}

async function main() {
  const [command, ...args] = process.argv.slice(2).filter(arg => arg !== '--no-replace-objects')
  if (command === 'ls-remote' && args.length === 1) {
    for (const ref of await refs(args[0])) {
      console.log(ref.oid + '\t' + ref.ref)
      if (ref.peeled) console.log(ref.peeled + '\t' + ref.ref + '^{}')
    }
    return
  }
  // @npmcli/git requests a mirror followed by init/checkout for a commit without an advertised ref.
  // Defer the download until checkout supplies that exact commit.
  if (
    command === 'clone' &&
    args.length === 4 &&
    args[0] === '--mirror' &&
    args[1] === '-q' &&
    args[3].endsWith('/.git')
  )
    return init(dirname(args[3]), args[2])
  const dir = process.cwd()
  if (command === 'init' && !args.length && fs.existsSync(join(dir, '.git/config'))) return
  if (command === 'checkout' && args.length === 1 && commit.test(args[0]))
    return checkout(dir, await git.getConfig({ fs, dir, path: 'remote.origin.url' }), args[0])
  if (command === 'rev-parse' && args.join(' ') === '--revs-only HEAD') {
    console.log(await git.resolveRef({ fs, dir, ref: 'HEAD' }))
    return
  }
  if (command === 'clone') {
    const ref = args[0] === '-b' ? args.splice(0, 2)[1] : 'HEAD'
    const [url, destination, ...flags] = args
    if (url && destination && flags.every(flag => flag === '--recurse-submodules' || flag === '--depth=1')) {
      const list = await refs(url)
      const target =
        list.find(item => item.ref === 'refs/tags/' + ref) ??
        list.find(item => item.ref === (ref === 'HEAD' ? ref : 'refs/heads/' + ref))
      if (target) return clone(url, destination, target.peeled || target.oid)
    }
  }
  throw new Error('网页工坊不支持此 Git 操作：' + command)
}

export { clone, refs }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })

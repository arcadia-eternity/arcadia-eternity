import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { exportMediaCache, withMediaArchive } from '../media-cache-archive.ts'
import { desktopMediaCache } from '../media-cache.ts'

const image = Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001', 'hex')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = sha256(image)
const address = hash => 'https://arcadia-media.invalid/sha256/' + hash
const mutable = 'https://example.test/icon.png'
const total = { files: 1, bytes: image.length }

it('distributes byte identities offline without transferring URL aliases or environment identity', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-media-transfer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const sender = desktopMediaCache(join(root, 'sender'))
  const receiverProfile = join(root, 'receiver')
  const receiver = desktopMediaCache(receiverProfile)
  const tar = join(root, 'cache.tar')
  await sender.write('arbitrary-source', mutable, image)
  await sender.write('another-source', address(digest), image)
  assert.deepEqual(await exportMediaCache(sender, tar), total)
  assert.deepEqual(await withMediaArchive(tar, archive => archive.install(receiver)), total)
  assert.equal(await receiver.has('new-env', address(digest), 256), true)
  assert.deepEqual(await receiver.read('new-env', address(digest), 256), image)
  assert.deepEqual(await receiver.read('also-new', address(digest), 256), image)
  assert.equal(await receiver.read('new-env', mutable, 256), null)
  await receiver.clear('new-env')
  assert.deepEqual(await receiver.read('new-env', address(digest), 256), image)
  assert.deepEqual(await exportMediaCache(receiver, join(root, 'reexport.tar')), total)
  const restarted = desktopMediaCache(
    receiverProfile,
    undefined,
    undefined,
    undefined,
    Promise.resolve(new Map([[mutable, digest]])),
  )
  assert.deepEqual(await restarted.read('new-env', mutable, 256), image)
  assert.equal(await restarted.has('new-env', mutable, 256), true)
  assert.equal(await restarted.has('new-env', mutable, 256, true), false)
})

it('attaches only the selected cached digests to environment and package payloads', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-media-transfer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const sender = desktopMediaCache(join(root, 'sender'))
  const receiver = desktopMediaCache(join(root, 'receiver'))
  const otherImage = Buffer.from(image)
  otherImage.writeUInt32BE(2, 16)
  const other = sha256(otherImage)
  await sender.write('a', address(digest), image)
  await sender.write('a', address(other), otherImage)
  for (const name of ['environment.json', 'package.tgz'] as const) {
    const bytes = Buffer.from(name + ' payload')
    const tar = join(root, name + '.tar')
    assert.deepEqual(await exportMediaCache(sender, tar, { hashes: [digest], attachment: { name, bytes } }), total)
    await withMediaArchive(tar, async archive => {
      assert.equal(archive.attachment?.name, name)
      assert.deepEqual(await readFile(archive.attachment!.file), bytes)
      assert.deepEqual(await archive.install(receiver), total)
    })
  }
  assert.deepEqual(await receiver.read('unrelated', address(digest), 256), image)
  assert.equal(await receiver.read('unrelated', address(other), 256), null)
})

it('rejects damaged archives before publishing media and exports cached bytes only', async t => {
  const root = await mkdtemp(join(tmpdir(), 'arcadia-media-transfer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const sender = desktopMediaCache(join(root, 'sender'), async () => image)
  const receiver = desktopMediaCache(join(root, 'receiver'))
  const tar = join(root, 'cache.tar')
  await assert.rejects(exportMediaCache(sender, tar), /没有可导出的缓存/)
  await sender.write('instance', address(digest), image)
  await exportMediaCache(sender, tar)
  const damaged = await readFile(tar)
  damaged[damaged.indexOf(image)] ^= 255
  await writeFile(tar, damaged)
  await assert.rejects(
    withMediaArchive(tar, archive => archive.install(receiver)),
    /资源哈希不匹配/,
  )
  assert.equal(await receiver.read('unrelated', address(digest), 256), null)
})

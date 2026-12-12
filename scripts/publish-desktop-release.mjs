import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  desktopReleaseAssetNames,
  desktopReleaseTargetKey,
  desktopReleaseTargets,
  inspectDesktopReleaseAsset,
  inspectDesktopReleaseTarget,
  releaseVersion,
} from './desktop-release-assets.mjs'
import { desktopR2Publisher } from './publish-desktop-r2.mjs'

const {
  DESKTOP_RELEASE_R2: mirror,
  DESKTOP_RELEASE_PRERELEASE: prerelease,
  DESKTOP_RELEASE_ID: releaseId,
  DESKTOP_RELEASE_TAG: tag,
  DESKTOP_RELEASE_VERSION: requestedVersion,
  SOURCE_COMMIT: commit,
  GITHUB_REPOSITORY: repository,
} = process.env
const version = releaseVersion(requestedVersion)
if (!/^\d+$/.test(releaseId) || !/^[a-f0-9]{40}$/.test(commit) || !repository || !tag)
  throw new Error('Missing exact desktop release identity')

const receiptDirectory = 'desktop-receipts'
const provenanceName = 'desktop-release-provenance.json'
const receiptPath = target => join(receiptDirectory, `${desktopReleaseTargetKey(target)}.json`)
const run = promisify(execFile)
const github = async args => (await run('gh', args)).stdout.trim()

async function uploadGitHubAssets(directory, assets) {
  const selected = await github([
    'release',
    'view',
    tag,
    '--repo',
    repository,
    '--json',
    'databaseId',
    '--jq',
    '.databaseId',
  ])
  if (selected !== releaseId) throw new Error('GitHub CLI selected a different desktop release')
  const existing = JSON.parse(
    await github(['api', `repos/${repository}/releases/${releaseId}/assets`, '--paginate', '--slurp']),
  ).flat()
  const pending = assets.filter(({ name, size, sha256 }) => {
    const matches = existing.filter(asset => asset.name === name)
    if (!matches.length) return true
    if (matches.length !== 1 || matches[0].size !== size || matches[0].digest !== `sha256:${sha256}`)
      throw new Error(`Existing GitHub desktop release asset differs: ${name}`)
    return false
  })
  // Publish installers and blockmaps before making the update manifest visible.
  for (const batch of [
    pending.filter(asset => !asset.name.endsWith('.yml')),
    pending.filter(asset => asset.name.endsWith('.yml')),
  ]) {
    if (batch.length)
      await github(['release', 'upload', tag, '--repo', repository, ...batch.map(asset => join(directory, asset.name))])
  }
}

async function publishAssets(directory, assets) {
  const githubUpload = uploadGitHubAssets(directory, assets)
  const r2Upload = mirror === 'true' && desktopR2Publisher().then(r2 => r2.upload(version, directory, assets))
  const results = await Promise.allSettled([githubUpload, r2Upload])
  const failures = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []))
  if (failures.length) throw new AggregateError(failures, 'Desktop release upload failed')
}

const [command, directory, platform, arch] = process.argv.slice(2)
if (command === 'upload' && directory) {
  const target = desktopReleaseTargets.find(candidate => candidate.platform === platform && candidate.arch === arch)
  if (!target || platform !== process.platform || arch !== process.arch)
    throw new Error('Unexpected native release target')
  const assets = await inspectDesktopReleaseTarget(directory, version, target)
  await mkdir(receiptDirectory, { recursive: true })
  const build = { format: 'arcadia.desktop-release-build/1', platform, arch, commit, version }
  const files = assets.map(({ name, size, sha512, sha256 }) => ({ name, size, sha512, sha256 }))
  await writeFile(receiptPath(target), JSON.stringify({ build, files }))
  await publishAssets(directory, assets)
} else if (command === 'finish') {
  const sources = []
  const files = []
  for (const target of desktopReleaseTargets) {
    const { build, files: assets } = JSON.parse(await readFile(receiptPath(target), 'utf8'))
    if (
      build?.format !== 'arcadia.desktop-release-build/1' ||
      build.commit !== commit ||
      build.version !== version ||
      build.platform !== target.platform ||
      build.arch !== target.arch ||
      !Array.isArray(assets) ||
      assets.map(asset => asset.name).join('\n') !== desktopReleaseAssetNames(version, target).all.join('\n')
    )
      throw new Error(`Invalid release receipt for ${desktopReleaseTargetKey(target)}`)
    sources.push({ platform: build.platform, arch: build.arch, build })
    files.push(...assets)
  }
  const provenance = { format: 'arcadia.desktop-release/1', version, commit, sources, files }
  await writeFile(provenanceName, JSON.stringify(provenance, null, 2) + '\n', { flag: 'wx' })
  const inventory = [await inspectDesktopReleaseAsset('.', provenanceName)]
  await publishAssets('.', inventory)
  if (mirror === 'true') {
    const r2 = await desktopR2Publisher()
    await r2.activate(version, prerelease === 'true')
  }
} else {
  throw new Error('Expected upload <directory> <platform> <arch> or finish')
}

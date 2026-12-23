import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const abandonedAfter = 15 * 60_000

export async function uploadGitHubAssets(directory, assets, { github, repository, tag, releaseId, sleep = delay }) {
  const root = `repos/${repository}/releases`
  async function inventory() {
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
    return JSON.parse(await github(['api', `${root}/${releaseId}/assets`, '--paginate', '--slurp'])).flat()
  }

  const existing = await inventory()
  // Check every name before changing anything. Never use --clobber on published assets.
  const pending = assets.filter(asset => !published(existing, asset))
  // Keep update manifests last. One file per request makes a timed-out upload unambiguous.
  for (const asset of pending.sort((a, b) => Number(a.name.endsWith('.yml')) - Number(b.name.endsWith('.yml')))) {
    const path = join(directory, asset.name)
    let rows = existing
    let timeout
    for (let attempt = 0; ; attempt++) {
      const placeholder = rows.find(row => row.name === asset.name)
      if (placeholder) {
        const endpoint = `${root}/assets/${placeholder.id}`
        const current = JSON.parse(await github(['api', endpoint]))
        if (
          current.id !== placeholder.id ||
          current.name !== asset.name ||
          current.updated_at !== placeholder.updated_at
        )
          throw new Error(`GitHub asset changed while recovering: ${asset.name}`)
        if (published([current], asset, attempt > 0)) break
        await github(['api', '--method', 'DELETE', endpoint])
        console.log(`Removed incomplete GitHub asset ${asset.name} (${current.id})`)
      }
      if (attempt === 3) throw timeout
      try {
        await github(['release', 'upload', tag, '--repo', repository, path])
        break
      } catch (error) {
        if (!/\bHTTP 408\b/.test(error.stderr || error.message)) throw error
        await sleep(2000 * 2 ** attempt)
        rows = await inventory()
        if (published(rows, asset, true)) break
        timeout = error
      }
    }
  }
}

function published(rows, asset, timedOut = false) {
  const matches = rows.filter(row => row.name === asset.name)
  if (!matches.length) return false
  const [row] = matches
  if (matches.length === 1) {
    if (row.state === 'uploaded' && row.size === asset.size && row.digest === `sha256:${asset.sha256}`) return true
    // A starter can advertise the complete file size even though the upload failed.
    if (
      row.state === 'starter' &&
      row.digest == null &&
      Number.isSafeInteger(row.id) &&
      row.id > 0 &&
      (row.size === 0 || row.size === asset.size) &&
      (timedOut || Date.now() - Date.parse(row.updated_at) >= abandonedAfter)
    )
      return false
  }
  throw new Error(`Existing GitHub desktop release asset differs or is still uploading: ${asset.name}`)
}

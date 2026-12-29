import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const command = (bin, ...args) => execFileSync(bin, args, { encoding: 'utf8' }).trim()
const branches = ['main', 'codex/expedition-release']
const validTag = /^(?:arcadia-eternity|data-pack-base)-v\d+\.\d+\.\d+$/

export function resolvePreview({ repository, branch, tag, runId, sha }, api) {
  const actions = path => api('actions/' + path)
  if (!branches.includes(branch)) throw Error('请选择 main 或 codex/expedition-release 分支')
  if (runId && tag) throw Error('版本标签与预览运行 ID 只需填写一项')
  if (runId && !/^[1-9]\d*$/.test(runId)) throw Error('预览运行 ID 应为正整数')
  if (tag && (branch !== 'main' || !validTag.test(tag))) throw Error('发版预览仅支持 main 分支上的客户端或基础包标签')

  // A release dispatch runs on main, but can build a tag older than the workflow's head_sha.
  // Look up artifacts by the actual build commit, then verify the successful upload independently.
  function* candidates() {
    if (runId) {
      yield { id: runId }
      return
    }
    const commit = tag
      ? api(`commits/tags/${tag}`).sha
      : sha || api(`branches/${encodeURIComponent(branch)}`).commit.sha
    if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('无法解析预览提交')
    const name = 'expedition-toy-' + commit
    const matches = []
    for (let page = 1; ; page++) {
      const { artifacts } = actions(`artifacts?name=${name}&per_page=100&page=${page}`)
      for (const artifact of artifacts) {
        const run = artifact.workflow_run
        if (!artifact.expired && artifact.name === name && run?.head_branch === branch)
          matches.push({ id: run.id, artifact: artifact.id })
      }
      if (artifacts.length < 100) break
    }
    yield* matches.sort((a, b) => b.artifact - a.artifact)
  }

  for (const candidate of candidates()) {
    const run = actions(`runs/${candidate.id}`)
    if (
      run.head_repository?.full_name !== repository ||
      run.head_branch !== branch ||
      run.path !== '.github/workflows/expedition-toy.yml' ||
      !['push', 'workflow_dispatch'].includes(run.event) ||
      run.conclusion !== 'success'
    )
      continue

    // A partial rerun can reuse an artifact from a previous attempt.
    const { jobs } = actions(`runs/${run.id}/attempts/${run.run_attempt}/jobs`)
    const upload = jobs.find(job => job.name === 'upload' && job.conclusion === 'success')
    const receipts = (upload?.steps ?? [])
      .filter(step => step.conclusion === 'success')
      .map(step => /^Create preview from artifact ([1-9]\d*)(?: · (\S+))?$/.exec(step.name))
      .filter(Boolean)
    if (receipts.length !== 1) continue
    const [, artifact, release] = receipts[0]
    if (candidate.artifact && String(candidate.artifact) !== artifact) continue
    if (tag && release !== tag) continue
    if (release && (branch !== 'main' || run.event !== 'workflow_dispatch' || !validTag.test(release))) continue
    if (!release && sha && run.head_sha !== sha) continue
    const built = actions('artifacts/' + artifact)
    if (built.expired || built.workflow_run?.id !== run.id || String(built.id) !== artifact) continue
    const source = release ? api('commits/tags/' + release).sha : run.head_sha
    if (!/^[0-9a-f]{40}$/.test(source) || built.name !== 'expedition-toy-' + source) continue
    if (!tag && !runId && sha && source !== sha) continue
    return { run: run.id, artifact, attempt: run.run_attempt, url: run.html_url }
  }
  throw Error(
    `找不到 ${runId || tag || branch} 对应的成功预览。仅接受整次运行成功且产物未过期的预览。` +
      '若自动提审失败，请先核对 Toy 后台。确认需补提后，在 main 用原标签新建 Expedition Toy Preview，关闭 auto_submit，核对新摘要后指定新运行 ID。',
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repository =
    process.env.GITHUB_REPOSITORY || command('gh', 'repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner')
  const tag = process.env.RELEASE_TAG
  const preview = resolvePreview(
    {
      repository,
      tag,
      runId: process.env.PREVIEW_RUN,
      sha: process.env.GITHUB_SHA,
      branch: process.env.GITHUB_REF_NAME || (tag ? 'main' : command('git', 'branch', '--show-current')),
    },
    path => JSON.parse(command('gh', 'api', `repos/${repository}/${path}`)),
  )
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `run=${preview.run}\nartifact=${preview.artifact}\n`)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `[预览 ${preview.run}](${preview.url}) · ZIP ${preview.artifact}\n`)
  } else {
    console.log(preview.run, preview.attempt)
  }
}

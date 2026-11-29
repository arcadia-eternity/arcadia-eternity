<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { authorCall, type AuthorJob, type SourceProject } from './types'
const props = defineProps<{
  mode: 'sync' | 'clone' | 'release'
  project?: string
  projectName?: string
  hasCommit?: boolean
  running?: boolean
  hasChanges?: boolean
  pack?: AuthorJob
  dirty?: boolean
  hasRemote?: boolean
  createOnSync?: boolean
}>()
const emit = defineEmits<{ bound: []; cloned: [project: SourceProject]; sync: []; syncStarted: [] }>()
interface Account {
  installationUrl?: string
  login?: string
  connecting: boolean
  verification?: { code: string; url: string }
  error?: string
}
interface Dashboard {
  error?: string
  target?: {
    manifestVersion: string
    packageRepositoryMatches: boolean
    repository: string
    tag: string
    head?: string
    branch?: string
    clean: boolean
  }
  tagged?: boolean
  runs?: { id: number; name: string; status: string; conclusion?: string; url: string }[]
  release?: { tag: string; draft: boolean; page: string; archive?: string; integrity?: string; visibility?: string }
}
const account = shallowRef<Account>(),
  dashboard = shallowRef<Dashboard>(),
  repos = ref<string[]>([]),
  selected = ref(''),
  repoName = ref(''),
  transferring = ref(false),
  newName = ref(
    (props.projectName ?? '')
      .replace(/[^a-z0-9._-]+/gi, '-')
      .replace(/^[^a-z0-9]+|-+$/gi, '')
      .slice(0, 100) || 'content-pack-' + (props.project ?? '').slice(0, 8),
  ),
  createdRepo = ref(''),
  privateRepo = ref(true),
  submittedTag = ref(''),
  publishGitHubRelease = ref(false),
  publishNpm = ref(false)
const error = ref(''),
  notice = ref(''),
  busy = ref(false)
let timer: ReturnType<typeof setTimeout>,
  alive = true
const call = <T,>(operation: string, extra: Record<string, unknown> = {}) =>
  authorCall<T>({ action: 'creator-github', id: props.project, operation, ...extra })
async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await fn()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}
async function accountState() {
  const next = await call<Account>('account')
  if (!alive) return
  account.value = next
  if (next.error) error.value = next.error
}
async function refresh() {
  await accountState()
  if (!alive) return
  if (!account.value?.login) {
    dashboard.value = undefined
    return
  }
  if (props.mode === 'clone') {
    await list()
    return
  }
  if (props.mode === 'sync') {
    if (props.createOnSync) emit('syncStarted')
    if (props.hasRemote) repoName.value = (await call<{ repository?: string }>('sync-target')).repository ?? ''
    else if (props.createOnSync && !createdRepo.value) await create()
    return
  }
  dashboard.value = await call<Dashboard>('dashboard')
  if (dashboard.value.error) error.value = dashboard.value.error
}
async function poll() {
  if (!alive) return
  if (!busy.value && !document.hidden) {
    const wasConnected = !!account.value?.login
    try {
      if (account.value?.login && dashboard.value?.target) await refresh()
      else {
        await accountState()
        if (alive && !wasConnected && account.value?.login) await run(refresh)
      }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  }
  if (alive) timer = setTimeout(poll, account.value?.connecting ? 1500 : 20000)
}
async function connect() {
  account.value = await call<Account>('connect')
  if (account.value.login) await refresh()
  clearTimeout(timer)
  timer = setTimeout(poll, 300)
}
async function disconnect() {
  account.value = await call<Account>('disconnect')
  dashboard.value = undefined
  repos.value = []
  selected.value = ''
}
async function list() {
  repos.value = await call<string[]>('repositories')
}
async function clone() {
  transferring.value = true
  try {
    emit('cloned', await call<SourceProject>('clone', { repository: selected.value }))
  } finally {
    transferring.value = false
  }
}
async function transfer(operation: 'fetch' | 'pull' | 'push') {
  transferring.value = true
  try {
    await authorCall({ action: 'git', id: props.project, operation, githubApp: true })
    notice.value = {
      fetch: '已获取远端更新',
      pull: '本地分支已同步',
      push: '已推送当前分支',
    }[operation]
    emit('bound')
  } finally {
    transferring.value = false
  }
}
async function create() {
  const result = await call<{ repository: string; bound: boolean; error?: string } | null>('create', {
    name: newName.value.trim(),
    private: privateRepo.value,
  })
  if (!result) return
  createdRepo.value = result.repository
  selected.value = result.repository
  if (!repos.value.includes(result.repository)) repos.value.push(result.repository)
  notice.value = '已创建 ' + result.repository
  if (!result.bound) {
    error.value = result.error || '请绑定已创建的仓库。'
    return
  }
  repoName.value = result.repository
  emit('bound')
}
async function bind() {
  await call('bind', { repository: selected.value })
  repoName.value = selected.value
  emit('bound')
}
async function saveRepository() {
  const target = dashboard.value?.target
  if (!target) return
  await call('save-repository', { repository: target.repository, manifestVersion: target.manifestVersion })
  await refresh()
  emit('bound')
}
async function dispatch() {
  const result = await call<{ submitted: boolean } | null>('dispatch', {
    jobId: props.pack?.jobId,
    publishGitHubRelease: publishGitHubRelease.value,
    publishNpm: publishNpm.value,
  })
  if (result?.submitted) {
    submittedTag.value = dashboard.value?.target?.tag ?? ''
    await refresh()
  }
}
async function copyRelease(field: 'archive' | 'integrity') {
  const archive = dashboard.value?.release?.[field]
  if (archive) {
    await navigator.clipboard.writeText(archive)
    notice.value = field === 'archive' ? '已复制安装链接' : '已复制归档校验值'
  }
}
async function open(url: string) {
  await call('open', { url })
}
const labels: Record<string, string> = {
  queued: '排队中',
  in_progress: '运行中',
  completed: '已结束',
  success: '成功',
  failure: '失败',
  cancelled: '已取消',
  waiting: '等待中',
  action_required: '需要处理',
  skipped: '已跳过',
}
onMounted(async () => {
  await run(refresh)
  if (alive) timer = setTimeout(poll, 1500)
})
onBeforeUnmount(() => {
  alive = false
  clearTimeout(timer)
})
</script>
<template>
  <section class="creator-github">
    <strong v-if="account?.login">{{ account.login }}</strong>
    <button v-if="mode === 'release' && account && (!account.login || !dashboard?.target)" @click="emit('sync')">
      前往 GitHub 同步
    </button>
    <div v-if="mode !== 'release' && account && !account.login">
      <template v-if="account.verification"
        ><code>{{ account.verification.code }}</code>
        <button @click="run(() => open(account!.verification!.url))">在 GitHub 输入设备码</button>
      </template>
      <span v-else-if="account.connecting">正在请求设备码…</span>
      <button v-else :disabled="busy" @click="run(connect)">连接 GitHub</button>
      <button v-if="account.connecting" @click="run(disconnect)">取消连接</button>
    </div>
    <template v-if="account?.login">
      <div v-if="mode !== 'release'">
        <button :disabled="busy" @click="run(disconnect)">断开连接</button>
        <button v-if="account.installationUrl" @click="run(() => open(account!.installationUrl!))">安装到仓库</button>
        <button @click="run(() => open('https://github.com/settings/installations'))">管理仓库授权</button>
      </div>
      <form v-if="mode === 'sync' && !hasRemote && !createdRepo" class="new-repo" @submit.prevent="run(create)">
        <label
          >仓库名称 <span>{{ account.login }} /</span
          ><input
            v-model.trim="newName"
            aria-label="仓库名称"
            required
            maxlength="100"
            pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,99}"
        /></label>
        <label
          >可见性<select v-model="privateRepo">
            <option :value="true">私有</option>
            <option :value="false">公开</option>
          </select></label
        >
        <button type="submit" :disabled="busy || !newName">创建并绑定仓库</button>
      </form>
      <div v-if="mode === 'clone' || (mode === 'sync' && !hasRemote)">
        <button :disabled="busy" @click="run(list)">列出授权仓库</button>
        <select v-if="repos.length" v-model="selected" aria-label="授权仓库">
          <option value="">选择仓库</option>
          <option v-for="repo in repos" :key="repo">{{ repo }}</option>
        </select>
        <button v-if="selected && mode === 'clone'" :disabled="busy" @click="run(clone)">克隆并打开</button>
        <button v-else-if="selected" :disabled="busy" @click="run(bind)">绑定所选仓库</button>
      </div>
      <template v-if="mode === 'sync' && hasRemote">
        <p v-if="repoName">{{ repoName }}</p>
        <div v-if="repoName">
          <button :disabled="busy" @click="run(() => transfer('fetch'))">获取更新</button>
          <button :disabled="busy || dirty || running || hasChanges" @click="run(() => transfer('pull'))">拉取</button>
          <button :disabled="busy || !hasCommit" @click="run(() => transfer('push'))">推送分支</button>
          <span v-if="!hasCommit">暂存要同步的文件并完成首次提交。</span>
        </div>
        <p v-else>当前远端不是 GitHub HTTPS 仓库，请使用本机 Git 同步。</p>
      </template>
      <button
        v-if="transferring"
        @click="authorCall({ action: 'git-cancel', id: mode === 'clone' ? 'clone' : project })"
      >
        取消传输
      </button>
      <button v-if="mode === 'release' && dashboard?.target" :disabled="busy" @click="run(refresh)">
        刷新发行状态
      </button>
      <template v-if="dashboard?.target">
        <section v-if="dashboard.release?.archive" class="published-release" aria-label="发行结果">
          <strong role="status">{{ dashboard.release.tag }} 已发布</strong>
          <div v-if="dashboard.release.visibility === 'public'" class="share-link">
            <input
              aria-label="安装链接"
              :value="dashboard.release.archive"
              readonly
              @focus="($event.target as HTMLInputElement).select()"
            />
            <button @click="run(() => copyRelease('archive'))">复制安装链接</button>
          </div>
          <p v-else>仓库未公开。向玩家分享此版本时，请发送 .tgz 文件。</p>
        </section>
        <p>{{ dashboard.target.repository }} · {{ dashboard.target.tag }}</p>
        <button
          v-if="!dashboard.target.packageRepositoryMatches"
          :disabled="dirty || busy"
          @click="run(saveRepository)"
        >
          将仓库地址写入包声明
        </button>
        <ul>
          <li v-for="row in dashboard.runs" :key="row.id">
            <button @click="run(() => open(row.url))">
              {{ row.name }} #{{ row.id }} · {{ labels[row.conclusion || row.status] || row.conclusion || row.status }}
            </button>
          </li>
        </ul>
        <p v-if="dashboard.tagged && !dashboard.release" role="status">{{ dashboard.target.tag }} 已发行</p>
        <p v-else-if="!dashboard.tagged && submittedTag === dashboard.target.tag" role="status">已提交发行工作流</p>
        <button v-if="dashboard.release" @click="run(() => open(dashboard!.release!.page))">
          {{ dashboard.release.draft ? '查看发行草稿' : '查看 GitHub Release' }}
        </button>
        <button v-if="dashboard.release?.integrity" @click="run(() => copyRelease('integrity'))">复制校验值</button>
        <template v-if="!dashboard.tagged">
          <label><input v-model="publishGitHubRelease" type="checkbox" />附加到 GitHub Release</label>
          <label><input v-model="publishNpm" type="checkbox" />同时发布到 npm</label>
        </template>
        <button
          v-if="!dashboard.tagged"
          :disabled="
            busy ||
            dirty ||
            pack?.kind !== 'release' ||
            pack.stale ||
            pack.state !== 'succeeded' ||
            (publishNpm && !dashboard.target.packageRepositoryMatches) ||
            !dashboard.target.branch ||
            !dashboard.target.clean
          "
          @click="run(dispatch)"
        >
          启动发行工作流
        </button>
      </template>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
  </section>
</template>
<style scoped>
.creator-github {
  display: grid;
  gap: 0.5rem;
}
.published-release {
  display: grid;
  gap: 0.5rem;
  padding: 0.8rem;
  border: 1px solid var(--author-accent);
  border-radius: 6px;
  background: var(--author-soft);
}
.share-link input {
  flex: 1 1 14rem;
  min-width: 0;
}
.share-link button {
  background: var(--author-accent);
  color: var(--author-on-accent);
}
.creator-github div,
.new-repo {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
button,
input:not([type='checkbox']),
select {
  font: inherit;
  color: inherit;
  border: 1px solid var(--author-border);
  border-radius: 6px;
  background: var(--author-panel);
  padding: 6px 10px;
  max-width: 100%;
}
label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
button:enabled,
summary {
  cursor: pointer;
}
button:enabled:hover {
  border-color: var(--author-accent);
}
button:disabled {
  opacity: 0.5;
}
p,
ul {
  margin: 0;
}
[role='alert'] {
  color: var(--el-color-danger);
}
</style>

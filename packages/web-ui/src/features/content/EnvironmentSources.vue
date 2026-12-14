<script setup lang="ts">
import { ref } from 'vue'
import { ElAlert, ElButton, ElDialog } from 'element-plus'
import { useRouter } from 'vue-router'
import { authorCall, projectRoute, type SourceProject } from '@/features/authoring/types'
import CreatorGitHubPanel from '@/features/authoring/CreatorGitHubPanel.vue'

const router = useRouter()
const visible = ref(false)
const busy = ref(false)
const github = ref(false)
const error = ref('')
const sources = ref<SourceProject[]>([])
async function run(operation: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await operation()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}
async function refresh() {
  sources.value = (await authorCall<SourceProject[]>({ action: 'list' })).filter(
    project => project.kind === 'environment' && !project.localEnvironmentId && !project.readOnly,
  )
}
function openDialog() {
  github.value = false
  void run(refresh)
}
async function open(project: SourceProject) {
  await router.push(projectRoute(project))
}
async function choose() {
  const project = await authorCall<SourceProject | null>({ action: 'open' })
  if (project) await open(project)
}
async function forget(id: string) {
  await authorCall({ action: 'forget', id })
  await refresh()
}
</script>
<template>
  <ElButton @click="visible = true">打开环境源码</ElButton>
  <ElDialog
    v-model="visible"
    title="打开环境源码"
    append-to-body
    destroy-on-close
    width="min(640px, 94vw)"
    @open="openDialog"
  >
    <ElAlert v-if="error" type="error" :title="error" :closable="false" />
    <ElButton type="primary" :disabled="busy" @click="run(choose)">打开项目文件夹</ElButton>
    <ElButton :aria-expanded="github" @click="github = !github">从 GitHub 打开</ElButton>
    <CreatorGitHubPanel v-if="github" mode="clone" @cloned="open" />
    <div v-for="project in sources" :key="project.id" class="source">
      <button :disabled="busy" @click="open(project)">
        {{ project.name }}<small>{{ project.directory }}</small>
      </button>
      <ElButton text :disabled="busy" title="保留源文件" @click="run(() => forget(project.id))">从列表移除</ElButton>
    </div>
  </ElDialog>
</template>
<style scoped>
.source {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}
.source button:first-child {
  flex: 1;
  text-align: left;
  overflow-wrap: anywhere;
  color: var(--el-color-primary);
  cursor: pointer;
}
.source small {
  display: block;
  color: var(--el-text-color-secondary);
}
</style>

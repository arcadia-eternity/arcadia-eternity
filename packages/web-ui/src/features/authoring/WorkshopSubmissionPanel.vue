<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import type { AuthorWorkshopRequest, AuthorWorkshopResult } from '@/types/authorWorkshop'
import { authorCall } from './types'

const props = defineProps<{ project: string }>()
const projectId = ref('')
const source = ref<AuthorWorkshopRequest['source']>('git')
const result = shallowRef<AuthorWorkshopResult>()
const busy = ref(false)
const error = ref('')
const copied = ref(false)

function clearResult() {
  result.value = undefined
  error.value = ''
  copied.value = false
}
watch([projectId, source], clearResult)

async function submit() {
  if (busy.value || !projectId.value) return
  clearResult()
  busy.value = true
  try {
    const request: AuthorWorkshopRequest = {
      action: 'workshop-submit',
      id: props.project,
      projectId: projectId.value,
      source: source.value,
    }
    result.value = await authorCall<AuthorWorkshopResult>({ ...request })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}

async function copyDeclaration() {
  const declaration = result.value?.declaration
  if (!declaration) return
  try {
    await navigator.clipboard.writeText(declaration)
    copied.value = true
    error.value = ''
  } catch {
    error.value = '无法访问剪贴板，请检查系统权限后重试'
  }
}
</script>

<template>
  <form @submit.prevent="submit">
    <label>
      工坊项目 ID
      <input v-model.trim="projectId" required maxlength="129" placeholder="creator.my-pack" :disabled="busy" />
    </label>
    <label>
      发行来源
      <select v-model="source" :disabled="busy">
        <option value="git">Git</option>
        <option value="npm">npm</option>
      </select>
    </label>
    <button type="submit" :disabled="busy || !projectId">{{ busy ? '正在检查…' : '检查并打开申请表' }}</button>
  </form>
  <p v-if="error || result?.error" role="alert">{{ error || result?.error }}</p>
  <p v-if="result?.verified.length" role="status">已通过检查 · {{ result.verified.join('、') }}</p>
  <ul v-if="result?.diagnostics.length" aria-label="发行检查结果">
    <li v-for="(item, index) in result.diagnostics" :key="index">
      <code v-if="item.version !== '*'">{{ item.version }}</code> {{ item.message }}
    </li>
  </ul>
  <div v-if="result?.declaration" class="paste">
    <button type="button" @click="copyDeclaration">{{ copied ? '已复制声明 JSON' : '复制声明 JSON' }}</button>
    <span v-if="result.requiresPaste">请将声明粘贴到申请表的 Declaration 字段。</span>
  </div>
</template>

<style scoped>
form,
.paste {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
label {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
button,
input,
select {
  font: inherit;
  color: inherit;
  background: var(--author-panel);
  border: 1px solid var(--author-border);
  border-radius: 6px;
  padding: 7px 10px;
  max-width: 100%;
}
button:enabled {
  cursor: pointer;
}
button:enabled:hover {
  border-color: var(--author-accent);
}
button:disabled {
  opacity: 0.5;
}
p,
ul,
.paste {
  margin: 8px 0 0;
  overflow-wrap: anywhere;
}
ul {
  padding-inline-start: 1.25rem;
}
[role='alert'] {
  color: var(--author-danger);
}
</style>

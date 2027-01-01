<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { customAlphabet } from 'nanoid'
import type { ManagedEnvironment } from '@/types/management'
import { localEnvironmentRequest } from './localEnvironmentPackages'
import { isExternalBrowserEnvironment, listBrowserEnvironments } from '@/services/browserWorkshopLibrary'
import type { PackageEnvironmentTarget } from './packageTarget'

const props = defineProps<{
  location: 'browser' | 'desktop' | 'server'
  options?: PackageEnvironmentTarget[]
  disabled?: boolean
  existingOnly?: boolean
}>()
const target = defineModel<PackageEnvironmentTarget>()
const loaded = ref<PackageEnvironmentTarget[]>([])
const error = ref('')
const loading = ref(false)
const selected = ref('')
const name = ref('')
const newId = 'custom-' + customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 16)()
const choices = computed(() => props.options ?? loaded.value)
async function load() {
  if (props.options) {
    if (!props.options.length && !props.existingOnly) selected.value = '+'
    return
  }
  if (props.location === 'server') return
  loading.value = true
  error.value = ''
  try {
    loaded.value =
      props.location === 'desktop'
        ? (
            await localEnvironmentRequest<{ environments: ManagedEnvironment[] }>({ action: 'snapshot' })
          ).environments.map(e => ({
            id: e.document.id,
            name: e.document.name,
            revision: e.revision,
            copyOnJoin: e.builtin || e.readOnly,
          }))
        : (await listBrowserEnvironments()).map(e => ({
            id: e.id,
            name: e.name,
            revision: e.editRevision,
            copyOnJoin: isExternalBrowserEnvironment(e),
          }))
    if (!props.existingOnly && !loaded.value.some(item => !item.copyOnJoin)) selected.value = '+'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法读取环境'
  } finally {
    loading.value = false
  }
}
void load()
watch(
  [selected, name, choices],
  () => {
    target.value =
      selected.value === '+' && name.value.trim()
        ? { id: newId, name: name.value.trim(), revision: null }
        : choices.value.find(item => item.id === selected.value)
  },
  { immediate: true },
)
</script>
<template>
  <div class="package-target">
    <label
      >{{ location === 'browser' ? '此浏览器的环境' : location === 'desktop' ? '本地客户端的环境' : '服务器环境'
      }}<select aria-label="目标环境" v-model="selected" :disabled="disabled || loading || !!error">
        <option value="" disabled>选择环境</option>
        <option v-for="item in choices" :key="item.id" :value="item.id">{{ item.name }}</option>
        <option v-if="!existingOnly" value="+">新建环境</option>
      </select></label
    >
    <label v-if="selected === '+'"
      >新环境名称<input aria-label="新环境名称" v-model="name" maxlength="80" :disabled="disabled"
    /></label>
    <span v-if="error" role="alert">{{ error }} <button type="button" @click="load">重试</button></span>
  </div>
</template>
<style scoped>
.package-target,
label {
  display: grid;
  min-width: 0;
  gap: 5px;
}
.package-target {
  gap: 8px;
}
select,
input {
  width: 100%;
  box-sizing: border-box;
  min-width: 0;
  min-height: 32px;
  padding-inline: 8px;
  color: var(--el-text-color-primary);
  background: var(--el-fill-color-blank);
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
}
</style>

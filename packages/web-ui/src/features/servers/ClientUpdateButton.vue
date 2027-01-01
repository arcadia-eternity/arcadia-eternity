<script setup lang="ts">
import { ElButton } from 'element-plus'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { applyAppUpdate, checkAppUpdate, subscribeToAppUpdate } from '@/app/registerWorker'
import { isDesktop } from '@/utils/env'
import { checkForUpdates } from '@/utils/version'

defineProps<{ tool?: boolean }>()
const emit = defineEmits<{ updateAvailable: [] }>()
const ready = ref(false)
const deferred = ref(false)
const checking = ref(false)
const note = ref('')
const showCheck = computed(() => isDesktop || (!ready.value && !!note.value))
let unsubscribe: (() => void) | undefined

async function check() {
  checking.value = true
  note.value = ''
  try {
    if (isDesktop) {
      return await checkForUpdates({
        onSuccess(hasUpdate) {
          if (hasUpdate) emit('updateAvailable')
          else note.value = '当前已是最新版本'
        },
        onError: () => (note.value = '检查更新失败'),
      })
    }
    const result = await checkAppUpdate()
    if (result === 'current') note.value = '暂未检测到新版'
  } catch {
    note.value = '检查更新失败'
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  if (isDesktop) return
  unsubscribe = subscribeToAppUpdate((value, blocked) => {
    ready.value = value
    deferred.value = blocked
  })
  if (!ready.value) void check()
})
onUnmounted(() => unsubscribe?.())

function refresh() {
  if (!deferred.value && !applyAppUpdate()) window.location.reload()
}
</script>

<template>
  <span v-if="!deferred" class="inline-flex items-center gap-2 text-sm">
    <span v-if="!ready && note" role="status">{{ note }}</span>
    <component
      :is="tool ? ElButton : 'button'"
      :type="tool ? 'primary' : 'button'"
      :class="{ 'seer-btn seer-btn--clear': !tool }"
      :disabled="checking && (showCheck || !ready)"
      @click="showCheck ? check() : refresh()"
    >
      <template v-if="showCheck">
        <template v-if="checking">检查中...</template>
        <slot v-else>检查更新</slot>
      </template>
      <template v-else>{{ ready ? '刷新更新' : checking ? '正在检查更新' : '刷新页面' }}</template>
    </component>
  </span>
</template>

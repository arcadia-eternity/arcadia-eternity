<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { onBeforeUnmount, ref } from 'vue'
import type { WorkerBattleSystem } from '@arcadia-eternity/battle/sandbox'

const props = defineProps<{ worker: Pick<WorkerBattleSystem, 'heartbeatReplies' | 'status'> }>()
const emit = defineEmits<{ reload: [] }>()
const waiting = ref(false)
const confirming = ref(false)
let replies = props.worker.heartbeatReplies
let visible = !document.hidden
let previous = performance.now()
let elapsed = 0

function reset() {
  elapsed = 0
  waiting.value = false
  confirming.value = false
}
function check() {
  const now = performance.now()
  const worker = props.worker
  // A hidden tab or suspended event loop says nothing about worker health.
  if (worker.status().state !== 'active' || replies !== worker.heartbeatReplies) {
    replies = worker.heartbeatReplies
    reset()
  } else if (visible) {
    elapsed += Math.min(now - previous, 1000)
    waiting.value = elapsed >= 15_000
  }
  previous = now
  visible = !document.hidden
}
function requestReload() {
  check()
  if (!visible || !waiting.value) return
  if (confirming.value) emit('reload')
  else confirming.value = true
}
const timer = setInterval(check, 1000)
document.addEventListener('visibilitychange', check)
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', check)
})
</script>

<template>
  <aside v-if="waiting" class="battle-recovery seer-window seer-window--metal seer-scan" role="alert">
    <span>{{ confirming ? '返回营地后，本场战斗需要重打。' : '战斗暂未响应' }}</span>
    <SeerButton variant="reflect" @click="reset">继续等待</SeerButton>
    <SeerButton variant="reflect" tone="gold" @click="requestReload">
      {{ confirming ? '确认重新读取' : '重新读取' }}
    </SeerButton>
  </aside>
</template>

<style scoped>
.battle-recovery {
  position: absolute;
  inset: max(1rem, env(safe-area-inset-top)) 0 auto;
  z-index: 9999;
  margin: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: fit-content;
  max-width: 90%;
  padding: 12px;
  color: var(--seer-text);
}
.battle-recovery button {
  min-height: 44px;
}
</style>

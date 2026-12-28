<script setup lang="ts">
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
  <aside v-if="waiting" class="battle-recovery" role="alert">
    <span>{{ confirming ? '返回营地后，本场战斗需要重打。' : '战斗暂未响应' }}</span>
    <button type="button" @click="reset">继续等待</button>
    <button type="button" @click="requestReload">{{ confirming ? '确认重新读取' : '重新读取' }}</button>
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
  color: #eef6ff;
  background: #07192ef5;
  border: 1px solid #77acbf;
  border-radius: 12px;
}
.battle-recovery button {
  cursor: pointer;
  border: 1px solid #8ea7be;
  border-radius: 8px;
  background: #12324b;
  color: inherit;
  min-height: 44px;
  padding: 8px 12px;
  font: inherit;
}
</style>

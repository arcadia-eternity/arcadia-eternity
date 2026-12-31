<script setup lang="ts">
import { onBeforeUnmount, shallowRef, watch } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { emblemName, skillName } from './labels'
import { battleFeedback, combineFeedback, type Feedback } from './battleFeedback'

const props = defineProps<{ marks: readonly unknown[] }>()
const store = useBattleStore()
const feedback = battleFeedback(
  { skill: skillName, mark: emblemName, instance: id => store.getMarkInfo(id)?.baseId },
  props.marks,
)
const rows = shallowRef<Feedback[]>([])
let timer: ReturnType<typeof setTimeout>
watch(
  () => store.log.length,
  (end, start) => {
    for (let i = start; i < end; i++) {
      const cue = feedback(store.log[i])
      if (!cue) continue
      rows.value = combineFeedback(rows.value, cue)
      clearTimeout(timer)
      timer = setTimeout(() => {
        rows.value = []
      }, 1900)
    }
  },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>
<template>
  <aside v-if="rows.length" class="exp-chain" role="status">
    <span v-for="row in rows" :key="row.from + '/' + row.result">
      <b>{{ row.from }}</b>
      <i />
      {{ row.result }}
      <em v-if="row.amount">{{ row.amount > 0 ? '+' : '' }}{{ row.amount }}</em>
    </span>
  </aside>
</template>
<style scoped>
.exp-chain {
  position: absolute;
  top: 42%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: grid;
  justify-items: center;
  gap: 6px;
  pointer-events: none;
  z-index: 55;
  font-size: 23px;
  font-weight: 800;
  text-shadow: 0 2px 2px black;
}
.exp-chain span {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--battle-text);
  padding: 5px 32px;
  background: linear-gradient(90deg, transparent, #031a33ec 10% 90%, transparent);
  animation: arrive 0.22s ease-out;
}
.exp-chain b {
  color: var(--battle-gold);
}
.exp-chain i {
  transform: rotate(45deg);
  width: 8px;
  height: 8px;
  background: var(--battle-cyan);
}
.exp-chain em {
  color: var(--battle-cyan);
  font-style: normal;
}
.battle-portrait .exp-chain {
  top: calc((100% - var(--dock-height)) / 2);
  font-size: 14px;
  width: max-content;
  max-width: 100%;
}
.battle-portrait.battle-doubles .exp-chain {
  top: calc(var(--status-bottom) + 38px);
  gap: 2px;
  line-height: 17px;
}
.battle-portrait.battle-doubles .exp-chain span {
  padding: 2px 16px;
  gap: 6px;
}
@keyframes arrive {
  from {
    opacity: 0;
    transform: translateY(7px);
  }
}
</style>

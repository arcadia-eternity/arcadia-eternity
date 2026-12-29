<script setup lang="ts">
import { computed } from 'vue'
import { DArrowRight, Ticket } from '@element-plus/icons-vue'
import { BattleMessageType } from '@arcadia-eternity/const'
import type { arenaBoard } from '@arcadia-eternity/expedition'
import { useBattleStore } from '@/stores/battle'

const props = defineProps<{ board: ReturnType<typeof arenaBoard>; skipping: boolean }>()
defineEmits<{ skip: [] }>()
const fast = defineModel<boolean>('fast', { required: true })
const store = useBattleStore()
const ticket = computed(() => props.board.ticket)
const label = computed(() =>
  ticket.value?.pick === 'prop' ? props.board.prop?.name : ticket.value?.pick === 'red' ? '红方胜' : '蓝方胜',
)
// Follow the visible turn, never the worker's already-computed result.
const missed = computed(() => {
  if (ticket.value?.pick !== 'prop') return false
  const { propKey, flipped } = props.board
  const hero = flipped ? store.opponent : store.currentPlayer
  if (propKey === 'pair') {
    for (const m of store.log) {
      if (m.type !== BattleMessageType.MarkApply || m.data.target !== hero?.activePet) continue
      if (m.data.baseMarkId === 'mark_yidui') return false
      if (['mark_shunzi', 'mark_wudui', 'mark_baozi'].includes(m.data.baseMarkId)) return true
    }
    return false
  }
  if (propKey === 'solo')
    return store.log.some(m => m.type === BattleMessageType.PetSwitch && m.data.player === hero?.id)
  if ((store.battleState?.currentTurn ?? 0) <= 5) return false
  return (
    propKey === 'quick' ||
    (propKey === 'fifth' &&
      !store.log.some(m => m.type === BattleMessageType.SkillUse && m.turn === 5 && m.data.user === hero?.activePet))
  )
})
</script>
<template>
  <section class="arena-watch" aria-label="斗鸡场观战">
    <div class="pair">
      <span class="red"><small>红方</small>{{ board.red.name }}</span>
      <i>VS</i>
      <span class="blue"><small>蓝方</small>{{ board.blue.name }}</span>
    </div>
    <div class="stub">
      <template v-if="ticket">
        <strong><Ticket />{{ label }}　×{{ board.odds[ticket.pick]?.toFixed(2) }}</strong>
        <span v-if="ticket.pick === 'prop'">{{ board.prop?.clue }}</span>
        <small>票面 {{ ticket.face }} 豆　猜中返 {{ ticket.payout }} 豆</small>
        <b v-if="missed" class="stamp">未中</b>
      </template>
      <template v-else>
        <strong>沙漠之鹰斗鸡场</strong>
        <small>只看不押</small>
      </template>
    </div>
    <div class="playback">
      <button type="button" class="battle-control" :aria-pressed="fast" :disabled="skipping" @click="fast = !fast">
        <DArrowRight />快进
      </button>
      <button type="button" class="battle-control" :disabled="skipping" @click="$emit('skip')">
        {{ skipping ? '结算中…' : '跳到结果' }}
      </button>
    </div>
  </section>
</template>
<style scoped>
.arena-watch {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  gap: 18px;
  font-size: 20px;
  font-weight: bold;
}
.pair,
.playback,
strong {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pair span {
  display: grid;
  place-items: center;
  min-width: 7em;
  padding: 8px 12px;
  border-radius: 6px;
  box-shadow:
    inset 0 0 0 1px #fff3,
    0 3px 0 #04152b;
  color: white;
}
.red {
  background: linear-gradient(#bd4c42, #8b242b);
}
.blue {
  background: linear-gradient(#2085bb, #154a85);
}
.pair i {
  color: #ffda8e;
}
.arena-watch small {
  font-size: 0.8em;
  font-weight: 600;
}
.stub {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 3px;
  min-width: 15em;
  padding: 9px 16px;
  font-size: 18px;
  border-radius: 8px;
  color: #422116;
  background: linear-gradient(110deg, #ffedbb, #ffda8c);
  outline: 1px dashed #a47139;
  outline-offset: -5px;
}
.stamp {
  position: absolute;
  right: -6px;
  top: 0;
  border: 3px double;
  color: #a9332c;
  background: #ffeabc;
  padding: 2px;
  transform: rotate(12deg);
}
.arena-watch svg {
  width: 1.1em;
}
.playback button {
  min-height: 48px;
  font-size: 18px;
}
.battle-portrait .arena-watch {
  height: 100%;
  flex-direction: column;
  gap: 8px;
  font-size: 16px;
}
.battle-portrait .stub {
  width: min(100%, 300px);
  font-size: 15px;
}
.battle-portrait .pair span {
  display: flex;
  gap: 6px;
  padding: 6px 8px;
}
.battle-portrait .playback button {
  min-width: 125px;
  font-size: 16px;
}
</style>

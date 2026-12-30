<script setup lang="ts">
import { computed } from 'vue'
import { DArrowRight, Ticket } from '@element-plus/icons-vue'
import { BattleMessageType } from '@arcadia-eternity/const'
import type { arenaBoard } from '@arcadia-eternity/expedition'
import { useBattleStore } from '@/stores/battle'
import { arenaCommentary } from './arenaCommentary'
import { useArenaSounds } from './arenaSounds'

const props = defineProps<{ board: ReturnType<typeof arenaBoard>; skipping: boolean }>()
defineEmits<{ skip: [] }>()
const fast = defineModel<boolean>('fast', { required: true })
const store = useBattleStore()
const currency = computed(() => (props.board.exhibition ? '筹码' : '豆'))
const ticket = computed(() => props.board.ticket)
const commentary = computed(() =>
  props.board.title && !props.skipping ? arenaCommentary(props.board.id, store.log) : undefined,
)
if (props.board.title)
  useArenaSounds(
    () => commentary.value?.sounds,
    () => fast.value,
  )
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
  <section class="arena-watch" :class="{ special: board.title }" aria-label="斗鸡场观战">
    <div v-if="board.title" class="commentary" role="status">
      <template v-if="commentary?.envelopes">
        <span v-for="letter in commentary.envelopes" :key="letter" class="envelope">{{ letter }}</span>
      </template>
      <template v-else>
        <span v-if="commentary?.replay !== undefined" class="replay">
          第三下回放
          <svg viewBox="0 0 72 34" aria-hidden="true" :class="{ reverse: board.flipped }">
            <path class="burst" fill="#fff9bc" d="m53 12 5-12 2 10 11-4-6 10 7 6-11-1 1 12-8-9-7 8 2-12-11-8z" />
            <g class="elbow" stroke-linejoin="round" stroke-linecap="round" fill="none">
              <path d="M3 28 47 17 14 5" stroke="#331e47" stroke-width="13" />
              <path d="M3 28 47 17 14 5" stroke="#9669bc" stroke-width="9" />
              <path d="M40 15 47 17 40 19" stroke="#ffc535" stroke-width="13" />
            </g>
          </svg>
          −{{ commentary.replay }}
        </span>
        {{ commentary?.line || board.title }}
      </template>
    </div>
    <div class="pair">
      <span class="red"><small>红方</small>{{ board.red.name }}</span>
      <i>VS</i>
      <span class="blue"><small>蓝方</small>{{ board.blue.name }}</span>
    </div>
    <div class="stub">
      <template v-if="ticket">
        <strong
          ><Ticket />{{ label
          }}<template v-if="board.id !== 's20'">　×{{ board.odds[ticket.pick]?.toFixed(2) }}</template></strong
        >
        <span v-if="ticket.pick === 'prop'">{{ board.prop?.clue }}</span>
        <small v-if="board.id === 's20'">实付 {{ ticket.paid }} {{ currency }}</small>
        <small v-else>票面 {{ ticket.face }} {{ currency }}　猜中返 {{ ticket.payout }} {{ currency }}</small>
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
.arena-watch.special {
  flex-wrap: wrap;
  row-gap: 6px;
}
.commentary {
  flex-basis: 100%;
  color: #ffdf93;
  text-align: center;
  font-size: 0.95em;
  text-shadow: 0 2px 3px #101923;
}
.replay,
.envelope {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  padding: 0 0.5em;
  margin: 0 0.3em;
  border-radius: 4px;
}
.replay {
  gap: 0.25em;
  background: #83333b;
  color: #fff9cd;
  font-size: 0.88em;
  box-shadow: inset 0 0 0 1px #ffb881;
}
.arena-watch .replay svg {
  width: 3em;
}
.reverse {
  transform: scaleX(-1);
}
.envelope {
  justify-content: center;
  color: #70261d;
  text-shadow: none;
  width: 2.6em;
  border: 2px dashed #c98857;
  background:
    linear-gradient(35deg, transparent 48%, #e4af74 49%, #fff3d5 53%) left,
    linear-gradient(-35deg, transparent 48%, #e4af74 49%, #fff3d5 53%) right,
    #ffe3aa;
  background-size: 50% 100%;
  background-repeat: no-repeat;
}
@media (prefers-reduced-motion: no-preference) {
  .elbow {
    animation: drive 0.62s ease-out both;
  }
  .burst {
    animation: stamp 0.2s 0.35s both;
    transform-origin: 56px 17px;
  }
  .envelope {
    animation: stamp 0.14s both;
  }
}
@keyframes drive {
  from {
    transform: translate(-26px, 8px);
  }
  75% {
    transform: translateX(5px);
  }
}
@keyframes stamp {
  from {
    opacity: 0;
    transform: scale(1.45) rotate(-12deg);
  }
}
.battle-portrait .arena-watch.special {
  flex-wrap: nowrap;
  gap: 4px;
}
.battle-portrait .commentary {
  flex: none;
  font-size: 14px;
  line-height: 1.3;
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

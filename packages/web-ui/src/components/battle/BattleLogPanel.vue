<script setup lang="ts">
import { computed, ref, shallowReactive, watch } from 'vue'
import BattleLogEntry from './BattleLogEntry.vue'
import BattleGlyph from './BattleGlyph.vue'
import { BattleMessageType as Message } from '@arcadia-eternity/const'
import { useBattleLogFormatter, type FormattedBattleMessage } from '@/composition/useBattleLogFormatter'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useBattleViewStore } from '@/stores/battleView'
import { useBattleStore } from '@/stores/battle'

const props = defineProps<{ compact?: boolean }>()
const gameSettingStore = useGameSettingStore()
const battleViewStore = useBattleViewStore()
const battleStore = useBattleStore()
const { format, localName } = useBattleLogFormatter()

// Round bookkeeping often arrives immediately after a hit. Keep its outcome readable.
const bookkeeping = new Set([
  Message.TurnStart,
  Message.TurnEnd,
  Message.SkillUseEnd,
  Message.RageChange,
  Message.HpChange,
  Message.TurnAction,
  Message.MarkUpdate,
  Message.EffectApply,
])

// Sealed blocks keep their DOM and never have to be diffed when a new hit arrives.
const blockSize = 64
const blocks = shallowReactive<FormattedBattleMessage[][]>([])
const count = computed(() => (blocks.length ? (blocks.length - 1) * blockSize + blocks.at(-1)!.length : 0))
const casts = new Map<number, string>()
const lastOutcome = ref<string>()
const latest = computed(() => lastOutcome.value ?? blocks.at(-1)?.at(-1)?.content)
const visibleTypes = computed(() => new Set(gameSettingStore.visibleLogTypes))

watch(
  () => ({
    length: battleStore.log.length,
    last: battleStore.log.at(-1),
    types: visibleTypes.value,
    name: localName?.value,
  }),
  (current, previous) => {
    const log = battleStore.log
    // Live events append. A replay seek replaces the log in place, even on forward seeks.
    const append =
      previous &&
      previous.length > 0 &&
      previous.length < current.length &&
      previous.last === log[previous.length - 1] &&
      previous.types === current.types &&
      previous.name === current.name
    if (!append) {
      blocks.length = 0
      casts.clear()
      lastOutcome.value = undefined
    }
    for (let i = append ? previous.length : 0; i < current.length; i++) {
      const msg = log[i]
      if (!current.types.has(msg.type)) continue
      let row = format(msg)
      // Pair damage only with its recorded cast, never the last skill seen on screen.
      if (msg.type === Message.SkillUse && msg.sequenceId !== undefined && row.summary)
        casts.set(msg.sequenceId, row.summary)
      if (msg.type === Message.Damage && msg.data.skillSequenceId !== undefined) {
        const cast = casts.get(msg.data.skillSequenceId)
        if (cast) row = { ...row, summary: cast + ' → ' + row.summary }
      }
      if (row.content && !bookkeeping.has(row.type)) lastOutcome.value = row.summary ?? row.content
      const block = blocks.at(-1)
      if (block && block.length < blockSize) block.push(row)
      else blocks.push(shallowReactive([row]))
    }
  },
  { immediate: true },
)

const logContainerRef = ref<HTMLElement | null>(null)
watch(
  () => (props.compact ? 0 : count.value),
  () => {
    const list = logContainerRef.value
    if (list) list.scrollTop = list.scrollHeight
  },
  { flush: 'post' },
)
</script>

<template>
  <button v-if="compact" class="battle-summary" aria-label="战斗记录" @click="battleViewStore.openLogDetail()">
    {{ latest || '等待战斗开始' }}
  </button>
  <section v-else data-testid="battle-log-panel" class="battle-log">
    <header class="battle-log__header">
      <span><BattleGlyph name="log" />战斗记录</span>
      <span class="battle-log__count">{{ count }} 条</span>
      <button
        class="battle-log__expand"
        title="日志详情"
        aria-label="日志详情"
        aria-haspopup="dialog"
        @click="battleViewStore.openLogDetail()"
      >
        <BattleGlyph name="expand" />
      </button>
    </header>
    <div
      data-testid="battle-log-list"
      ref="logContainerRef"
      class="battle-log__list seer-scroll-compact"
      role="log"
      aria-label="战斗记录"
    >
      <p v-if="!count" class="battle-log__empty">等待战斗开始</p>
      <div v-for="(block, index) in blocks" :key="index" v-memo="[block, block.length]">
        <BattleLogEntry v-for="(msg, offset) in block" :key="offset" :message="msg" />
      </div>
    </div>
  </section>
</template>
<style scoped>
.battle-summary {
  display: block;
  width: 100%;
  height: 100%;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #e6fbff;
  border-bottom: 1px solid #25778d;
  font-size: 13px;
}
.battle-summary:before {
  content: '›';
  color: #6ff;
  margin-right: 8px;
}
.battle-log {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}
.battle-log__header {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--battle-line);
  flex: none;
}
.battle-log__header > span:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--battle-cyan);
}
.battle-log__count {
  margin-left: auto;
  font-size: 10px;
  color: var(--battle-muted);
}
.battle-log__expand {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--battle-muted);
  cursor: pointer;
}
.battle-log__expand:hover,
.battle-log__expand:focus-visible {
  color: var(--battle-cyan);
  outline: 1px solid currentColor;
}
.battle-log__list {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 12px;
  --seer-scroll-thumb: var(--battle-line);
}
.battle-log__empty {
  color: var(--battle-muted);
  font-size: 12px;
  padding: 12px 0;
}
</style>

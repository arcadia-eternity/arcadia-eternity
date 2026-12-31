<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import BattleLogEntry from './BattleLogEntry.vue'
import BattleGlyph from './BattleGlyph.vue'
import { BattleMessageType as Message } from '@arcadia-eternity/const'
import { useBattleLogFormatter } from '@/composition/useBattleLogFormatter'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useBattleViewStore } from '@/stores/battleView'
import { useBattleStore } from '@/stores/battle'

const props = defineProps<{ compact?: boolean }>()
const gameSettingStore = useGameSettingStore()
const battleViewStore = useBattleViewStore()
const battleStore = useBattleStore()
const { format } = useBattleLogFormatter()

// Pair damage only with its recorded cast, never the last skill seen on screen.
const formattedMessages = computed(() => {
  const casts = new Map<number, string>()
  return battleStore.log
    .filter(msg => gameSettingStore.visibleLogTypes.has(msg.type))
    .map(msg => {
      const row = format(msg)
      if (msg.type === Message.SkillUse && msg.sequenceId !== undefined && row.summary)
        casts.set(msg.sequenceId, row.summary)
      if (msg.type === Message.Damage && msg.data.skillSequenceId !== undefined) {
        const cast = casts.get(msg.data.skillSequenceId)
        if (cast) return { ...row, summary: cast + ' → ' + row.summary }
      }
      return row
    })
})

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
const latest = computed(() => {
  const rows = formattedMessages.value
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    if (row.content && !bookkeeping.has(row.type)) return row.summary ?? row.content
  }
  return rows.at(-1)?.content
})
const logContainerRef = ref<HTMLElement | null>(null)
watch(
  () => (props.compact ? 0 : formattedMessages.value.length),
  async () => {
    await nextTick()
    if (logContainerRef.value) {
      logContainerRef.value.scrollTop = logContainerRef.value.scrollHeight
    }
  },
)
</script>

<template>
  <button v-if="compact" class="battle-summary" aria-label="战斗记录" @click="battleViewStore.openLogDetail()">
    {{ latest || '等待战斗开始' }}
  </button>
  <section v-else data-testid="battle-log-panel" class="battle-log">
    <header class="battle-log__header">
      <span><BattleGlyph name="log" />战斗记录</span>
      <span class="battle-log__count">{{ formattedMessages.length }} 条</span>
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
      <p v-if="!formattedMessages.length" class="battle-log__empty">等待战斗开始</p>
      <BattleLogEntry v-for="(msg, index) in formattedMessages" :key="msg.receivedAt + index" :message="msg" />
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

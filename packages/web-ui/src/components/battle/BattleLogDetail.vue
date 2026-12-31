<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, useTemplateRef } from 'vue'
import { BattleMessageType } from '@arcadia-eternity/const'
import BattleGlyph from './BattleGlyph.vue'
import { useBattleLogFormatter, type FormattedBattleMessage } from '@/composition/useBattleLogFormatter'
import { useBattleStore } from '@/stores/battle'

const emit = defineEmits<{ close: [] }>()

const battleStore = useBattleStore()
const { format } = useBattleLogFormatter()

type Category = 'skill' | 'hp' | 'mark' | 'rage' | 'pet' | 'system'

const CATEGORIES: { id: Category; label: string; types: BattleMessageType[] }[] = [
  {
    id: 'skill',
    label: '技能',
    types: [
      BattleMessageType.SkillUse,
      BattleMessageType.SkillMiss,
      BattleMessageType.SkillUseFail,
      BattleMessageType.SkillUseEnd,
    ],
  },
  {
    id: 'hp',
    label: '体力',
    types: [
      BattleMessageType.Damage,
      BattleMessageType.DamageFail,
      BattleMessageType.Heal,
      BattleMessageType.HealFail,
      BattleMessageType.HpChange,
      BattleMessageType.PetRevive,
    ],
  },
  {
    id: 'mark',
    label: '印记与效果',
    types: [
      BattleMessageType.MarkApply,
      BattleMessageType.MarkDestroy,
      BattleMessageType.MarkExpire,
      BattleMessageType.MarkUpdate,
      BattleMessageType.EffectApply,
      BattleMessageType.EffectApplyFail,
      BattleMessageType.StatChange,
      BattleMessageType.Transform,
      BattleMessageType.TransformEnd,
    ],
  },
  { id: 'rage', label: '怒气', types: [BattleMessageType.RageChange] },
  {
    id: 'pet',
    label: '出场',
    types: [
      BattleMessageType.PetSwitch,
      BattleMessageType.PetDefeated,
      BattleMessageType.ForcedSwitch,
      BattleMessageType.FaintSwitch,
    ],
  },
]

const categoryOf = new Map<BattleMessageType, Category>(
  CATEGORIES.flatMap(category => category.types.map(type => [type, category.id] as const)),
)
const ALL_CATEGORIES = [...CATEGORIES, { id: 'system' as const, label: '系统', types: [] }]

const activeCategories = ref(new Set<Category>(['skill', 'hp', 'mark', 'rage', 'pet']))
const query = ref('')

function toggleCategory(id: Category) {
  const next = new Set(activeCategories.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  activeCategories.value = next
}

type TurnGroup = { id: string; turn: number; entries: FormattedBattleMessage[] }

// TurnStart messages become group headers instead of entries.
const turns = computed<TurnGroup[]>(() => {
  const groups: TurnGroup[] = [{ id: 'battle-log-turn-0', turn: 0, entries: [] }]
  for (const msg of battleStore.log) {
    if (msg.type === BattleMessageType.TurnStart) {
      groups.push({ id: `battle-log-turn-${groups.length}`, turn: msg.data.turn, entries: [] })
      continue
    }
    groups[groups.length - 1].entries.push(format(msg))
  }
  return groups
})

const visibleTurns = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return turns.value
    .map(group => ({
      ...group,
      entries: group.entries.filter(
        entry =>
          entry.content &&
          activeCategories.value.has(categoryOf.get(entry.type) ?? 'system') &&
          (!keyword || entry.content.toLowerCase().includes(keyword)),
      ),
    }))
    .filter(group => group.entries.length)
})

const visibleCount = computed(() => visibleTurns.value.reduce((sum, group) => sum + group.entries.length, 0))

function turnLabel(turn: number) {
  return turn === 0 ? '开场' : `第 ${turn} 回合`
}

const listRef = useTemplateRef('listRef')
function jumpTo(id: string) {
  listRef.value?.querySelector(`#${id}`)?.scrollIntoView({ block: 'start' })
}

const expanded = shallowReactive(new WeakMap<FormattedBattleMessage, string>())
function toggleEntry(event: Event, entry: FormattedBattleMessage) {
  if ((event.currentTarget as HTMLDetailsElement).open) expanded.set(entry, JSON.stringify(entry.data, null, 2))
  else expanded.delete(entry)
}

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copyLog() {
  const text = visibleTurns.value
    .map(group => [`【${turnLabel(group.turn)}】`, ...group.entries.map(entry => entry.content)].join('\n'))
    .join('\n\n')
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1500)
  } catch (error) {
    console.warn('复制战斗日志失败:', error)
  }
}

const closeRef = useTemplateRef('closeRef')
const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
onMounted(async () => {
  closeRef.value?.focus()
  await nextTick()
  if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight
})
onBeforeUnmount(() => {
  clearTimeout(copiedTimer)
  opener?.focus()
})
</script>

<template>
  <div
    class="battle-log-detail"
    data-testid="battle-log-detail"
    @click.self="emit('close')"
    @keydown.esc="emit('close')"
  >
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="battle-log-detail-title"
      class="battle-log-detail__window seer-window seer-window--metal"
    >
      <span class="seer-hex seer-hex--frame" aria-hidden="true"></span>
      <header class="battle-log-detail__header">
        <span class="battle-log-detail__count"><BattleGlyph name="log" />{{ visibleCount }} 条</span>
        <h2 id="battle-log-detail-title" class="seer-title">战斗日志</h2>
        <div class="battle-log-detail__actions">
          <SeerButton variant="glass" @click="copyLog">{{ copied ? '已复制' : '复制' }}</SeerButton>
          <button
            ref="closeRef"
            class="seer-btn seer-btn--close"
            title="关闭"
            aria-label="关闭"
            @click="emit('close')"
          ></button>
        </div>
      </header>
      <div class="battle-log-detail__filters">
        <button
          v-for="category in ALL_CATEGORIES"
          :key="category.id"
          class="seer-tab seer-tab--check"
          :aria-pressed="activeCategories.has(category.id)"
          @click="toggleCategory(category.id)"
        >
          {{ category.label }}
        </button>
        <label class="battle-log-detail__search seer-search"
          ><input v-model="query" type="search" class="seer-input" placeholder="搜索" aria-label="搜索"
        /></label>
      </div>
      <div class="battle-log-detail__body">
        <nav class="battle-log-detail__turns seer-scan seer-scroll-compact" aria-label="回合">
          <button v-for="group in visibleTurns" :key="group.id" @click="jumpTo(group.id)">
            {{ turnLabel(group.turn) }}
          </button>
        </nav>
        <div
          ref="listRef"
          class="battle-log-detail__list seer-inset seer-scan seer-scroll-compact"
          role="log"
          aria-label="战斗日志详情"
        >
          <p v-if="!visibleTurns.length" class="battle-log-detail__empty">没有记录</p>
          <section v-for="group in visibleTurns" :id="group.id" :key="group.id" class="battle-log-detail__turn">
            <h3><span class="seer-ticks" aria-hidden="true"></span>{{ turnLabel(group.turn) }}</h3>
            <details
              v-for="(entry, index) in group.entries"
              :key="entry.sequenceId ?? entry.receivedAt + index"
              :open="expanded.has(entry)"
              @toggle="toggleEntry($event, entry)"
              class="battle-log-detail__entry"
              :data-log-type="entry.type"
            >
              <summary>
                <span class="battle-log-detail__dot" aria-hidden="true"></span>
                <span class="battle-log-detail__content">{{ entry.content }}</span>
                <time>{{ entry.timestamp }}</time>
              </summary>
              <pre v-if="expanded.has(entry)">{{ expanded.get(entry) }}</pre>
            </details>
          </section>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.battle-log-detail {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000a;
}
.battle-log-detail__window {
  position: relative;
  container-type: inline-size;
  width: 1000px;
  height: 760px;
  display: flex;
  flex-direction: column;
}
.battle-log-detail__header {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 1fr minmax(200px, 52%) 1fr;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  margin: 0 14px;
}
.battle-log-detail__count,
.battle-log-detail__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.battle-log-detail__count {
  color: var(--seer-sub);
  font-size: 14px;
  text-shadow: 0 1px 2px #000;
}
.battle-log-detail__count svg {
  color: var(--seer-light);
  width: 20px;
  height: 20px;
}
.battle-log-detail__actions {
  justify-content: flex-end;
}
.battle-log-detail__filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 14px;
  padding: 6px 0 13px;
}
.battle-log-detail__search {
  margin-left: auto;
  width: 210px;
}
.battle-log-detail__body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 10px;
  margin: 0 12px 12px;
}
.battle-log-detail__turns,
.battle-log-detail__list {
  min-height: 0;
  overflow-y: auto;
  --seer-scroll-thumb: #3386a1;
}
.battle-log-detail__turns {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 6px;
  background-color: #07192a;
  border: 1px solid #1a4860;
  border-radius: 6px;
}
.battle-log-detail__turns button {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px;
  color: var(--seer-sub);
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  border-bottom: 1px solid #153954;
}
.battle-log-detail__turns button::before {
  content: '';
  width: 6px;
  height: 6px;
  transform: rotate(45deg);
  border-top: 2px solid #2d99b0;
  border-right: 2px solid #2d99b0;
}
.battle-log-detail__turns button:is(:hover, :focus-visible) {
  color: var(--seer-light);
  background: #0d3548;
}
.battle-log-detail__list {
  padding: 0 14px 14px;
  background-color: #041122;
  --seer-scan-ink: #33e1ff08;
}
.battle-log-detail__turn h3 {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 9px 4px;
  background: linear-gradient(90deg, #0d3146, #061322 82%);
  color: var(--seer-gold);
  font: 16px/1.3 var(--seer-title);
  border-bottom: 1px solid var(--seer-rule);
}
.battle-log-detail__turn h3::after {
  content: '';
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, #39d9f4, transparent);
}
.battle-log-detail__entry {
  --entry-accent: var(--seer-cyan);
  border-bottom: 1px solid #1b3c534f;
  font-size: 14px;
  line-height: 1.55;
}
.battle-log-detail__entry summary {
  display: grid;
  grid-template-columns: 6px minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px;
  padding: 9px 6px;
  cursor: pointer;
  list-style: none;
}
.battle-log-detail__entry summary::-webkit-details-marker {
  display: none;
}
.battle-log-detail__entry[open] summary,
.battle-log-detail__entry summary:hover {
  background: #10344b99;
}
.battle-log-detail__dot {
  width: 5px;
  height: 5px;
  margin-top: 8px;
  background: var(--entry-accent);
}
.battle-log-detail__content {
  overflow-wrap: anywhere;
}
.battle-log-detail__entry time {
  color: var(--seer-sub);
  font: 12px/1.8 var(--seer-body);
  font-variant-numeric: tabular-nums;
}
.battle-log-detail__entry pre {
  margin: 0 0 8px 20px;
  padding: 8px 10px;
  max-height: 240px;
  overflow: auto;
  background: #081c2d;
  border-radius: 4px;
  color: var(--seer-sub);
  font-size: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@container (max-width: 670px) {
  .battle-log-detail__header {
    grid-template-columns: auto 1fr auto;
    min-height: 48px;
    gap: 5px;
    margin: 0 8px;
  }
  .battle-log-detail__count {
    font-size: 12px;
    gap: 4px;
  }
  .battle-log-detail__count svg {
    display: none;
  }
  .battle-log-detail__header h2 {
    font-size: 18px;
    gap: 4px;
  }
  .battle-log-detail__actions {
    gap: 5px;
  }
  .battle-log-detail__actions .seer-glass {
    font-size: 13px;
    padding: 6px 8px;
  }
  .battle-log-detail__filters {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5px;
    margin: 0 6px;
    padding: 0 0 8px;
  }
  .battle-log-detail__filters .seer-tab {
    font-size: 13px;
    padding: 3px 0;
  }
  .battle-log-detail__search {
    width: 100%;
    grid-column: 1/-1;
  }
  .battle-log-detail__body {
    gap: 5px;
    margin: 0 5px 6px;
    grid-template-columns: 68px minmax(0, 1fr);
  }
  .battle-log-detail__turns {
    padding: 5px 2px;
  }
  .battle-log-detail__turns button {
    padding: 8px 0;
    justify-content: center;
    font-size: 12px;
  }
  .battle-log-detail__turns button::before {
    display: none;
  }
  .battle-log-detail__list {
    padding: 0 5px 8px;
  }
  .battle-log-detail__entry summary {
    padding: 7px 2px;
    gap: 5px;
    font-size: 13px;
  }
  .battle-log-detail__entry time {
    font-size: 10px;
  }
}
.battle-log-detail__entry[data-log-type='DAMAGE'],
.battle-log-detail__entry[data-log-type='PET_DEFEATED'] {
  --entry-accent: var(--battle-danger);
}
.battle-log-detail__entry[data-log-type='HEAL'],
.battle-log-detail__entry[data-log-type='PET_REVIVE'] {
  --entry-accent: var(--battle-hp);
}
.battle-log-detail__entry[data-log-type='SKILL_USE'],
.battle-log-detail__entry[data-log-type='BATTLE_END'] {
  --entry-accent: var(--battle-gold);
}
.battle-log-detail__empty {
  color: var(--battle-muted);
  font-size: 13px;
  padding: 16px 0;
}
</style>

<script setup lang="ts">
import { computed, inject, ref, useTemplateRef, watch } from 'vue'
import type { MarkMessage } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import { battleTooltipsDisabledKey } from '@/symbol/battleTooltip'
import { hiddenBattleMarks } from './markVisibility'
import Mark from './Mark.vue'

const props = defineProps<{
  marks: MarkMessage[]
  side: 'left' | 'right'
  columns: number
  rows?: 1 | 2
  shield?: number
}>()
const battle = useBattleStore()
const hidden = inject(hiddenBattleMarks, undefined)
const disabled = inject(battleTooltipsDisabledKey, undefined)
const marks = computed(() => (hidden ? props.marks.filter(mark => !hidden.has(mark.baseId)) : props.marks))

// Reserve the final cell only when there is something to expand.
const visible = computed(() => {
  const capacity = props.columns * (props.rows ?? 2) - (props.shield ? 2 : 0)
  return marks.value.length > capacity ? marks.value.slice(0, capacity - 1) : marks.value
})
const remaining = computed(() => marks.value.length - visible.value.length)
const details = useTemplateRef('details')
const expanded = ref(false)
const page = ref(0)
// Keep even a large list inside the field. The page controls take the place of one row.
const pageSize = computed(() => (remaining.value > 40 ? 30 : 40))
const pages = computed(() => Math.ceil(remaining.value / pageSize.value))
const overflow = computed(() => {
  const start = visible.value.length + page.value * pageSize.value
  return marks.value.slice(start, start + pageSize.value)
})

function close() {
  expanded.value = false
  page.value = 0
}
function dismissOutside(event: Event) {
  const target = event.target
  if (!(target instanceof Element) || details.value?.contains(target)) return
  if (!target.closest('[role="tooltip"]')) close()
}
function onEscape() {
  close()
  details.value?.querySelector('summary')?.focus()
}

watch(expanded, (open, _, onCleanup) => {
  if (!open) return
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('focusin', dismissOutside)
  onCleanup(() => {
    document.removeEventListener('pointerdown', dismissOutside, true)
    document.removeEventListener('focusin', dismissOutside)
  })
})
watch([remaining, () => disabled?.value], ([count, blocked]) => {
  if (!count || blocked) close()
  else if (page.value >= pages.value) page.value = pages.value - 1
})
</script>

<template>
  <div
    v-if="marks.length || shield"
    class="battle-status__marks"
    :dir="side === 'right' ? 'rtl' : 'ltr'"
    :style="{ '--columns': columns }"
  >
    <span v-if="shield" class="shield">盾 {{ shield }}</span>
    <Mark v-for="mark in visible" :key="mark.id" :mark="mark" :replay="battle.isReplayMode" pet-mark />
    <details v-if="remaining" ref="details" class="battle-status__more" :open="expanded" @keydown.esc="onEscape">
      <summary
        :class="{ large: remaining > 99 }"
        :aria-label="`${expanded ? '收起' : '展开'}其余 ${remaining} 个印记`"
        @click.prevent="expanded ? close() : (expanded = true)"
      >
        +{{ remaining }}
      </summary>
      <div v-if="expanded" class="more-panel" :style="{ '--count': pages > 1 ? 10 : overflow.length }">
        <Mark v-for="mark in overflow" :key="mark.id" :mark="mark" :replay="battle.isReplayMode" pet-mark />
        <div v-if="pages > 1" class="pages">
          <button type="button" aria-label="上一页印记" :disabled="!page" @click="page--">‹</button>
          {{ page + 1 }} / {{ pages }}
          <button type="button" aria-label="下一页印记" :disabled="page === pages - 1" @click="page++">›</button>
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.battle-status__marks {
  position: absolute;
  display: grid;
  grid-template-columns: repeat(var(--columns), var(--mark-size));
  grid-auto-rows: var(--mark-size);
  gap: var(--mark-gap);
  pointer-events: auto;
}
.battle-status__marks > *,
.more-panel > * {
  direction: ltr;
}
/* A negative screen-reader margin would extend the mirrored grid by a pixel. */
.battle-status__marks :deep(.sr-only) {
  margin: 0;
}
.battle-status__marks :deep(.battle-detail-trigger) {
  display: block;
}
.battle-status__marks :deep(.battle-mark__trigger),
summary {
  width: var(--mark-size);
  height: var(--mark-size);
}
.battle-status__marks :deep(.battle-mark__stack) {
  right: 0;
  bottom: 0;
  padding: 0 2px;
  font-size: 10px;
  line-height: 11px;
  min-width: 12px;
}
.shield {
  grid-column: span 2;
  align-self: center;
  background: #142745db;
  color: #8ef3ff;
  border-radius: 5px;
  font-size: 11px;
  text-align: center;
  white-space: nowrap;
  padding: 1px 0;
}
summary,
.pages button {
  display: grid;
  place-items: center;
  background: var(--battle-panel-soft);
  color: var(--battle-cyan);
  border: 1px solid var(--battle-line);
  border-radius: 5px;
  cursor: pointer;
  font:
    700 var(--more-font, 11px)/1 Arial,
    sans-serif;
  list-style: none;
}
summary.large {
  font-size: 9px;
  letter-spacing: -0.04em;
}
summary::-webkit-details-marker {
  display: none;
}
summary:hover,
details[open] summary,
.pages button:enabled:hover {
  border-color: var(--battle-cyan);
}
.more-panel {
  --mark-size: 27px;
  position: absolute;
  top: calc(100% + var(--panel-gap, 6px));
  left: 0;
  display: grid;
  grid-template-columns: repeat(min(var(--count), 8), var(--mark-size));
  grid-auto-rows: var(--mark-size);
  gap: 4px;
  padding: 7px;
  background: var(--battle-panel);
  border: 1px solid var(--battle-line);
  border-radius: 8px;
  z-index: 100;
}
[dir='rtl'] .more-panel {
  direction: rtl;
  left: auto;
  right: 0;
}
.pages {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
}
.pages button {
  width: 36px;
  height: 27px;
  font-size: 20px;
  line-height: 1;
}
.pages button:disabled {
  opacity: 0.4;
}
.battle-portrait .more-panel {
  grid-template-columns: repeat(min(var(--count), 10), var(--mark-size));
  gap: 3px;
  padding: 5px;
}
.battle-portrait [dir='ltr'] .more-panel {
  bottom: calc(100% + var(--panel-gap, 6px));
  top: auto;
}
.battle-portrait .partner [dir='ltr'] .more-panel {
  right: 0;
  left: auto;
}
.battle-portrait .partner [dir='rtl'] .more-panel {
  left: 0;
  right: auto;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { slots, type ExpeditionContent, type Member } from '@arcadia-eternity/expedition'
import { Category } from '@arcadia-eternity/const'
import { Lightning } from '@element-plus/icons-vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
const props = defineProps<{
  content: ExpeditionContent
  member: Member
  active?: (move: string, climax: boolean) => boolean
  allowed?: (move: string, climax: boolean) => boolean
  compact?: boolean
  selected?: number
}>()
const emit = defineEmits<{ pick: [index: number, move: string, climax: boolean] }>()
const cells = computed(() => {
  const { content, member } = props
  const limits = slots(content.index, member.skills)
  return [false, true].flatMap(climax => {
    const moves = member.skills.filter(m => (content.index.getSkill(m).category === Category.Climax) === climax)
    return Array.from({ length: Math.max(moves.length, climax ? limits.climaxMax : limits.normalMax) }, (_, i) => {
      const move = moves[i] ?? ''
      return {
        move,
        climax,
        active: props.active?.(move, climax),
        disabled: props.allowed && !props.allowed(move, climax),
      }
    })
  })
})
</script>
<template>
  <div class="loadout" :class="{ compact }">
    <div class="moves slots">
      <component
        v-for="(cell, i) in cells"
        :key="i"
        :is="cell.active ? 'button' : 'div'"
        class="slot"
        :class="{ 'equipped-move': cell.move, empty: !cell.move, critical: cell.climax }"
        :aria-pressed="cell.active ? selected === i : undefined"
        :disabled="cell.active && cell.disabled"
        @click="cell.active && !cell.disabled && emit('pick', i, cell.move, cell.climax)"
      >
        <span v-if="cell.climax" class="critical-title"><Lightning aria-hidden="true" />必杀技</span>
        <ExpeditionSkill large-icon v-if="cell.move" :content="content" :member="member" :move="cell.move" />
        <span v-else>{{ cell.active ? '＋ 装入空槽' : cell.climax ? '未装备' : '空槽' }}</span>
        <slot v-if="cell.move" :move="cell.move"
      /></component>
    </div>
  </div>
</template>
<style scoped>
.loadout {
  display: flex;
  gap: 0.6rem;
}
.loadout .moves {
  flex: 1;
  min-width: 0;
  align-content: start;
}
.moves {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
  gap: 12px;
}
.equipped-move,
.moves button {
  text-align: left;
  padding: 1rem;
  border: 1px solid #365873;
  border-radius: 0.75rem;
  background: #142e47;
}
.moves :deep(.skill-facts) {
  gap: 0.55rem;
}
.moves :deep(.skill-facts > strong) {
  font-size: 1.15em;
}
.moves :deep(.skill-metrics) {
  font-size: 0.9em;
}
.moves button:not(:disabled):hover {
  border-color: #7bdeff;
}
.loadout {
  flex-direction: column;
  container-type: inline-size;
}
.moves.slots {
  grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 0.78fr);
  gap: 0.55rem;
}
.slots .slot {
  min-width: 0;
  min-height: 9rem;
  padding: 0.8rem;
  border-radius: 0.8rem;
  border: 2px solid #447697;
  background: linear-gradient(#1c4463, #13314c);
  box-shadow:
    inset 0 2px #ffffff18,
    0 3px #061626;
  overflow-wrap: anywhere;
}
.slots .empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #a5c5dc;
  background: #0b2034;
  border: 2px dashed #386080;
  box-shadow: inset 0 3px 8px #03111e80;
}
.slots .critical {
  grid-column: 3;
  grid-row: 1/3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  border: 2px solid #d69942;
  background: linear-gradient(#553b35, #281f32);
  color: #ffe2aa;
}
.critical-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  color: #ffcf68;
  font-weight: 900;
}
.critical-title svg {
  width: 2rem;
  height: 2rem;
}
.empty .critical-title svg {
  width: 3.5rem;
  height: 3.5rem;
}
.slots button[aria-pressed='true'] {
  border-color: #67faff;
  box-shadow: inset 0 0 0 2px #138eaf;
}
.slots :deep(.skill-metrics) {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  gap: 0.2rem 0.45rem;
}
.slots :deep(.skill-metrics > span) {
  border: none;
  padding: 0;
  background: none;
}
@container (width < 690px) {
  .moves.slots {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }
  .slots .critical {
    grid-column: 1/-1;
    grid-row: auto;
    min-height: 4rem;
    flex-direction: row;
  }
  .critical-title {
    flex-direction: row;
  }
  .empty .critical-title svg {
    width: 1.6rem;
    height: 1.6rem;
  }
}
@container (width < 470px) {
  .moves.slots .slot {
    padding: 0.5rem;
    font-size: 0.85rem;
  }
  .slots :deep(.skill-metrics svg) {
    display: none;
  }
  .slots :deep(.skill-metrics) {
    display: flex;
  }
  .slots .critical:not(.empty) {
    flex-direction: column;
  }
}
@media (width < 730px) {
  .moves {
    grid-template-columns: minmax(0, 1fr);
  }
  .moves .equipped-move,
  .moves button {
    padding: 0.75rem;
  }
  .moves :deep(.skill-facts) {
    gap: 0.35rem;
  }
}
.slots .critical :deep(.badge) {
  border-color: #ffcd69;
  background: #382235;
}

.compact .moves.slots {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
}
.compact .moves.slots .slot {
  min-height: 3.5rem;
  padding: 0.45rem;
  font-size: 0.85rem;
}
.compact .moves.slots .critical {
  grid-column: 1/-1;
  grid-row: auto;
  flex-direction: row;
}
.compact .critical-title {
  flex-direction: row;
}
.compact .critical-title svg {
  width: 1.5rem;
  height: 1.5rem;
}
.compact .moves :deep(.skill-facts) {
  gap: 0.25rem;
}
.compact .slot:has(.skill-facts) {
  align-items: start;
}
</style>

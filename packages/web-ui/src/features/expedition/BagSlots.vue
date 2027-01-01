<script setup lang="ts">
import GemSocket from './GemSocket.vue'
import { computed } from 'vue'
import { slots, type ExpeditionContent, type Member } from '@arcadia-eternity/expedition'
import { Category } from '@arcadia-eternity/const'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { skillName, skillUpgrades } from './labels'
import ExpeditionSkill from './ExpeditionSkill.vue'
const props = defineProps<{
  content: ExpeditionContent
  member: Member
  active?: (move: string, climax: boolean) => boolean
  allowed?: (move: string, climax: boolean) => boolean
  compact?: boolean
  constellation?: boolean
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
  <div v-if="constellation" class="constellation">
    <svg viewBox="0 0 300 300" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="150" cy="150" r="108" stroke-width="2" />
      <circle cx="150" cy="150" r="103" stroke-dasharray="4 3" />
      <circle cx="150" cy="150" r="97" />
      <path d="M150 42 213.5 237.4 47.3 116.6H252.7L86.5 237.4Z" stroke-width="2" />
      <path d="M150 182 117 158 130 119H170L183 158Z" stroke-width="2" />
      <g v-for="i in 5" :key="i" :transform="'rotate(' + i * 72 + ' 150 150)'">
        <path d="M150 58V84L160 94V104M146 75V95L139 102M164 73H176L190 87" />
        <circle cx="160" cy="106" r="2" />
        <circle cx="138" cy="103" r="2" />
        <circle cx="192" cy="89" r="3" />
      </g>
    </svg>
    <span class="hub">招式<br />宝石</span>
    <div
      v-for="(cell, i) in cells"
      :key="i"
      class="star-point"
      :style="{ '--angle': ((i + 1) * 360) / cells.length + 'deg' }"
    >
      <GemSocket :charged="!!cell.move && skillUpgrades(member, cell.move).length > 0">
        <ElementIcon v-if="cell.move" :element="content.index.getSkill(cell.move).element" :size="26" />
      </GemSocket>
      <span class="socket-label" :class="{ ultimate: cell.climax }">{{
        cell.move ? skillName(cell.move) : cell.climax ? '必杀空槽' : '空槽'
      }}</span>
    </div>
  </div>
  <div v-else class="loadout" :class="{ compact }">
    <div class="moves slots">
      <component
        v-for="(cell, i) in cells"
        :key="i"
        :is="cell.active ? 'button' : 'div'"
        class="slot seer-bag-skill"
        :class="{ 'equipped-move': cell.move, empty: !cell.move, critical: cell.climax }"
        :aria-pressed="cell.active ? selected === i : undefined"
        :disabled="cell.active && cell.disabled"
        @click="cell.active && !cell.disabled && emit('pick', i, cell.move, cell.climax)"
      >
        <ExpeditionSkill large-icon v-if="cell.move" :content="content" :member="member" :move="cell.move" />
        <template v-else
          ><GemSocket aria-hidden="true">{{ cell.climax ? '必' : '＋' }}</GemSocket
          ><span>{{ cell.active ? '装入空槽' : cell.climax ? '未装备必杀技' : '空槽' }}</span></template
        >
        <slot v-if="cell.move" :move="cell.move"
      /></component>
    </div>
  </div>
</template>
<style scoped>
.constellation {
  position: relative;
  width: min(94%, 25rem);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  margin: auto;
  container-type: inline-size;
}
.constellation > svg {
  position: absolute;
  width: 100%;
  color: #0ac9d4;
  filter: drop-shadow(0 0 3px #00fbff91);
}
.hub {
  color: var(--seer-light);
  text-align: center;
  font: 4.3cqw/1.08 var(--seer-title);
  transform: translateY(-10%);
}
.star-point {
  position: absolute;
  left: calc(50% + 36% * sin(var(--angle)));
  top: calc(50% - 36% * cos(var(--angle)));
  transform: translate(-50%, -50%);
  display: grid;
  justify-items: center;
}
.star-point .seer-socket {
  width: 16cqw;
}
.socket-label {
  position: absolute;
  top: 87%;
  padding-inline: 0.35em;
  color: #94f8ff;
  font: clamp(10px, 3.65cqw, 16px)/1.4 var(--seer-title);
  text-align: center;
  width: max-content;
  max-width: 24cqw;
  background: #011221;
  border-radius: 4px;
  box-shadow: 0 0 4px #0da2b599;
}
.socket-label.ultimate {
  color: var(--seer-gold);
}
.loadout {
  container-type: inline-size;
}
.slots {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.slots .slot {
  min-height: 7em;
}
.slots .critical {
  grid-column: 1/-1;
  min-height: 4em;
}
.slots .empty {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.5em;
  color: var(--seer-sub);
  background-color: #020a14;
}
.empty .seer-socket {
  font: 1.1em var(--seer-title);
  width: 2.35em;
  color: var(--edge);
}
@container (width < 460px) {
  .slots {
    gap: 6px;
    font-size: 13px;
  }
  .slots .slot {
    padding: 8px;
  }
  .slots :deep(.skill-metrics) {
    gap: 3px 9px;
  }
  .slots :deep(.skill-metrics svg) {
    display: none;
  }
  .slots .empty {
    flex-direction: column;
  }
  .slots .critical.empty {
    flex-direction: row;
  }
}
@container (width < 288px) {
  .slots {
    grid-template-columns: minmax(0, 1fr);
  }
}
.compact .slot {
  min-height: 3.5em;
  font-size: 0.9em;
}
</style>

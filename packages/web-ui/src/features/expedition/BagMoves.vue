<script setup lang="ts">
import { computed, ref } from 'vue'
import { Category } from '@arcadia-eternity/const'
import type { Member, ExpeditionContent } from '@arcadia-eternity/expedition'
import BagSlots from './BagSlots.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import { skillName } from './labels'
type Option = { move: string; equip: boolean; replace: readonly string[]; teachers?: readonly string[] }
const props = defineProps<{
  content: ExpeditionContent
  member: Member
  options: readonly Option[]
  initialMove?: string
  confirm?: 'recall' | 'learn' | 'transfer'
}>()
const emit = defineEmits<{ equip: [move: string, old: string] }>()
const candidate = ref(props.initialMove ?? '')
const choice = computed(() => props.options.find(o => o.move === candidate.value))
const selected = ref<{ index: number; move: string; climax: boolean }>()
function accepts(option: Option, move: string, climax: boolean) {
  return move
    ? option.replace.includes(move)
    : option.equip && (props.content.index.getSkill(option.move).category === Category.Climax) === climax
}
function compatible(option: Option) {
  const slot = selected.value
  return !slot || accepts(option, slot.move, slot.climax)
}
function pick(index: number, move: string, climax: boolean) {
  selected.value = selected.value?.index === index ? undefined : { index, move, climax }
  if (!props.confirm) equip()
}
function choose(move: string) {
  candidate.value = candidate.value === move ? '' : move
  if (!props.confirm) equip()
}
const replacing = computed(() => {
  const option = choice.value
  if (!option || !compatible(option)) return undefined
  if (selected.value) return selected.value.move
  if (
    option.equip &&
    (props.confirm === 'transfer' ||
      props.confirm === 'learn' ||
      (props.confirm === 'recall' && !option.replace.length))
  )
    return ''
  return undefined
})
function equip() {
  if (choice.value && replacing.value !== undefined) emit('equip', choice.value.move, replacing.value)
}
</script>
<template>
  <div class="move-editor">
    <BagSlots
      :member="member"
      :content="content"
      :selected="selected?.index"
      :active="(m, c) => options.some(o => accepts(o, m, c))"
      :allowed="(m, c) => !choice || accepts(choice, m, c)"
      @pick="pick"
    />
    <div v-if="options.length" class="moves candidates">
      <h5>{{ confirm === 'recall' ? '可回忆' : confirm === 'transfer' ? '可传授' : '可装备' }}</h5>
      <button
        v-for="option in options"
        :key="option.move"
        :aria-pressed="candidate === option.move"
        :disabled="!compatible(option)"
        @click="choose(option.move)"
      >
        <span v-if="option.teachers">{{ option.teachers.join('、') }} 传授</span>
        <ExpeditionSkill
          large-icon
          :content="content"
          :member="member"
          :move="option.move"
          :replacing="compatible(option) ? (selected?.move ?? (choice === option ? replacing : undefined)) : undefined"
        />
      </button>
    </div>

    <div v-if="confirm" class="confirm">
      <span v-if="choice && replacing !== undefined"
        >换招后 {{ [...member.skills.filter(s => s !== replacing), choice.move].map(skillName).join('、') }}</span
      >
      <button :disabled="replacing === undefined" @click="equip">
        {{
          replacing
            ? '用 ' + skillName(candidate) + ' 替换 ' + skillName(replacing)
            : confirm === 'recall'
              ? '确认回忆'
              : replacing === ''
                ? '装入 ' + skillName(candidate)
                : '确认装备'
        }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.move-editor {
  container-type: inline-size;
}
.candidates {
  margin-top: 1rem;
}
.confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0;
  background: #0c1b2d;
  position: sticky;
  bottom: -1rem;
  z-index: 2;
}
.confirm button {
  margin-left: auto;
}
h5 {
  grid-column: 1/-1;
  margin: 0;
  color: #9eedff;
}
.moves {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
  gap: 12px;
}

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
.moves button[aria-pressed='true'] {
  border-color: #67faff;
  background: #214e68;
}
</style>

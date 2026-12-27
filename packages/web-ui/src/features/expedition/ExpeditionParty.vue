<script setup lang="ts">
import i18next from 'i18next'
import { computed } from 'vue'
import { activePair, openingMember, type Run } from '@arcadia-eternity/expedition'
import { Flag, WarningFilled } from '@element-plus/icons-vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
import { genderLabels } from './labels'
import { memberHpLabel } from './memberHp'

const props = defineProps<{
  run: Run
  selected?: string
  disabled?: boolean
  eligible?: string[]
  compact?: boolean
  doubles?: boolean
}>()
const emit = defineEmits<{ select: [id: string] }>()
const data = useGameDataStore()
const pair = computed(() => activePair(props.run))
const formName = computed(
  () =>
    props.run.fusion &&
    i18next.t(props.run.fusion.species + '.name', { ns: 'species', nsSeparator: false, defaultValue: '合体中' }),
)
const openers = computed(() => {
  const lead = openingMember(props.run)
  const partner = props.doubles
    ? props.run.team.find(m => m.hp > 0 && m.id !== lead?.id && m.id !== pair.value?.[1].id)
    : undefined
  return [lead?.id, partner?.id]
})
function element(species: string) {
  const id = data.getSpecies(species)?.element
  return id && gameplayName('element', id, data.getElement(id)?.name)
}
</script>

<template>
  <div class="party-strip" :class="{ compact }" role="group" aria-label="当前队伍">
    <button
      v-for="m in run.team"
      :key="m.id"
      :aria-pressed="selected === m.id"
      :disabled="disabled || (eligible && !eligible.includes(m.id))"
      type="button"
      @click="emit('select', m.id)"
    >
      <PetIcon
        class="party-avatar"
        aria-hidden="true"
        :species="data.getSpecies(m.species)"
        :id="data.getSpecies(m.species)?.num"
      />
      <span
        ><b>
          <Flag v-if="openers.includes(m.id)" aria-hidden="true" />
          {{ openers.includes(m.id) ? '首发 · ' : '' }}{{ m.name
          }}<small v-if="pair?.includes(m)"> · {{ pair[0] === m ? formName : '合体中' }}</small>
          <span :title="genderLabels[m.gender].name" :aria-label="genderLabels[m.gender].name">{{
            genderLabels[m.gender].symbol
          }}</span>
        </b>
        <small>
          <ElementIcon
            v-if="data.getSpecies(m.species)"
            :element="data.getSpecies(m.species)!.element"
            :size="16"
            aria-hidden="true"
          />
          {{ element(m.species) }}
          <WarningFilled v-if="!m.hp" class="fainted" aria-hidden="true" />
          {{ memberHpLabel(m, data) }}
        </small>
        <meter min="0" max="1" :value="m.hp" aria-hidden="true"
      /></span>
    </button>
  </div>
</template>

<style scoped>
.party-strip {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.25rem 0;
}
.party-strip button {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.6rem;
  color: inherit;
  background: #17324d;
  border: 1px solid #566f8b;
  border-radius: 0.5rem;
  text-align: left;
}
.party-strip button[aria-pressed='true'] {
  border-color: #a2d6ff;
}
.party-strip meter {
  display: block;
  width: 100%;
  height: 0.5rem;
}
.party-strip b,
.party-strip small {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.party-strip svg {
  width: 1em;
  height: 1em;
  color: #9cd4ff;
}
.party-strip .fainted {
  color: #ffb0a2;
}
.party-avatar {
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
}

.compact {
  container-type: inline-size;
  justify-content: safe center;
}
.compact button {
  flex: 1 1 0;
  min-width: 0;
  max-width: 13rem;
  flex-direction: column;
  justify-content: center;
  padding: 0.4rem 0.1rem;
  background: linear-gradient(#244d70, #112e49);
}
.compact .party-avatar {
  width: clamp(2rem, 12cqw, 4rem);
  height: clamp(2rem, 12cqw, 4rem);
}
.compact button > span:last-child {
  width: 94%;
}
.compact b,
.compact small {
  justify-content: center;
  flex-wrap: wrap;
  font-size: 0.8rem;
}
@container (width < 750px) {
  .compact:has(button:nth-child(4)) button {
    position: relative;
  }
  .compact:has(button:nth-child(4)) :is(b, small) {
    font-size: 0;
    height: 0;
    gap: 0;
  }
  .compact:has(button:nth-child(4)) small > * {
    display: none;
  }
  .compact:has(button:nth-child(4)) b svg {
    position: absolute;
    top: 0;
    right: 0;
    font-size: 1rem;
    color: #ffe371;
  }
}
</style>

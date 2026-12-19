<script setup lang="ts">
import { openingMember, type Run } from '@arcadia-eternity/expedition'
import { Flag, WarningFilled } from '@element-plus/icons-vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'

defineProps<{ run: Run; selected?: string; disabled?: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()
const data = useGameDataStore()
function hp(m: Run['team'][number]) {
  if (!m.hp) return '已倒下'
  return 'HP ' + Math.ceil(m.hp * 100) + '%'
}
function element(species: string) {
  const id = data.getSpecies(species)?.element
  return id && gameplayName('element', id, data.getElement(id)?.name)
}
</script>

<template>
  <div class="party-strip" role="group" aria-label="当前队伍">
    <button
      v-for="m in run.team"
      :key="m.id"
      :aria-pressed="selected === m.id"
      :disabled="disabled"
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
          <Flag v-if="m.id === openingMember(run)?.id" aria-hidden="true" />
          {{ m.id === openingMember(run)?.id ? '首发 · ' : '' }}{{ m.name }}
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
          {{ hp(m) }}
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
</style>

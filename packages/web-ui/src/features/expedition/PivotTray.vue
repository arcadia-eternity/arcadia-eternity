<script setup lang="ts">
import { computed, ref } from 'vue'
import { pivotActionId } from '@arcadia-eternity/expedition'
import type { RegisteredActionSelection } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
import { skillName } from './labels'

const props = defineProps<{ actions: readonly RegisteredActionSelection[] }>()
const emit = defineEmits<{ use: [action: RegisteredActionSelection]; cancel: [] }>()
const store = useBattleStore()
const data = useGameDataStore()
const selected = ref('')
const options = computed(() => {
  const active = store.currentPlayer?.activePet
  const skills = active && store.getPetById(active)?.skills
  if (!skills) return []
  return skills.flatMap(move => {
    const targets = props.actions.flatMap(action => {
      if (action.action !== pivotActionId || !action.option.startsWith(move.id + '/')) return []
      const pet = store.currentPlayer?.team?.find(p => p.id === action.option.split('/')[1])
      return pet ? [{ action, pet, species: data.getSpecies(pet.speciesID) }] : []
    })
    return targets.length ? [{ move, targets }] : []
  })
})
const current = computed(() => options.value.find(o => o.move.id === selected.value) ?? options.value[0])
</script>

<template>
  <section class="pivot" aria-label="游击">
    <div class="moves">
      <button
        v-for="{ move } in options"
        :key="move.id"
        :aria-pressed="current?.move === move"
        class="battle-control"
        @click="selected = move.id"
      >
        {{ skillName(move.baseId) }} · {{ move.rage }} 怒
      </button>
      <button class="battle-control cancel" @click="emit('cancel')">返回</button>
    </div>
    <div class="recipients" aria-label="接手者">
      <button
        v-for="{ pet, action, species } in current?.targets"
        :key="pet.id"
        class="battle-control"
        @click="emit('use', action)"
      >
        <PetIcon aria-hidden="true" :species="species" :id="species?.num" />
        <strong>{{ pet.name }}</strong>
        <span>{{ pet.currentHp }} / {{ pet.maxHp }}</span>
      </button>
    </div>
  </section>
</template>
<style scoped>
.pivot {
  display: grid;
  gap: 8px;
  height: 100%;
  grid-template-rows: auto 1fr;
}
.moves,
.recipients {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
}
.moves .battle-control {
  min-width: 0;
  padding: 0 10px;
}
.moves button[aria-pressed='true'] {
  color: #ffdc68;
  border-color: currentColor;
}
.recipients .battle-control {
  width: 17%;
  display: grid;
  grid-template-columns: 42% 1fr;
  grid-template-rows: repeat(2, 1fr);
  padding: 4px;
  height: 78px;
  column-gap: 3px;
}
.recipients button > :first-child {
  grid-row: 1/3;
  width: 100%;
  height: auto;
}
.recipients strong,
.recipients span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
}
.recipients span {
  font-size: 12px;
  color: #87edff;
}
</style>

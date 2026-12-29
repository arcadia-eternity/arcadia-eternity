<script setup lang="ts">
import { effectiveElements } from '@arcadia-eternity/const'
import { computed } from 'vue'
import { experienceProgress, type Member } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { gameplayName } from '@/i18n/environment'
import GenderIcon from '@/components/GenderIcon.vue'
import { memberHpLabel } from './memberHp'

const props = defineProps<{ member: Member; status?: string; fusion?: boolean }>()
const data = useGameDataStore()
const xp = computed(() => (props.fusion ? undefined : experienceProgress(props.member)))
const species = computed(() => data.getSpecies(props.member.species))
</script>

<template>
  <div class="member-header">
    <PetIcon class="portrait" :species="species" :id="species?.num" aria-hidden="true" />
    <div>
      <div class="name">
        <span v-if="status" class="status">{{ status }}</span><strong>{{ member.name }}</strong>
        <GenderIcon :gender="member.gender" />
      </div>
      <div class="facts">
        <template v-if="species">
          <template v-for="kind in effectiveElements(species, data.rules?.mechanics?.dualElements)" :key="kind"
            ><ElementIcon :element="kind" :size="17" aria-hidden="true" />
            <span>{{ gameplayName('element', kind, data.getElement(kind)?.name) }}</span></template
          >
        </template>
        <span>Lv.{{ member.level }}</span>
        <span>{{ memberHpLabel(member, data) }} <template v-if="!member.hp"> · 已倒下</template></span>
      </div>
      <div v-if="xp?.required" class="exp">
        <progress class="seer-progress" aria-label="升级经验" :value="xp.current" :max="xp.required" />
        <span>经验 {{ xp.current }} / {{ xp.required }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.member-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0;
}
.exp {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  color: #9cd4ff;
  flex-wrap: wrap;
}
.exp progress {
  width: 6rem;
  height: 0.55rem;
}
.portrait {
  width: 3.75rem;
  height: 3.75rem;
  flex: none;
  border: 1px solid #566f8b;
  border-radius: 0.65rem;
  background-color: #142a43;
}
.name,
.facts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.5rem;
}
.name strong {
  color: var(--seer-light);
  font: 1.38rem/1.2 var(--seer-title);
  text-shadow: 0 2px #001628;
}
.facts {
  color: var(--seer-text);
}
.facts > span:last-child {
  color: #bdf65d;
}
.status {
  font-size: 0.85rem;
  font-family: var(--seer-title);
  color: var(--seer-gold);
}
</style>

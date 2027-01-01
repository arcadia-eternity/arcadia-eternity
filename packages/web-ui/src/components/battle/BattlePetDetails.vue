<script setup lang="ts">
import { computed } from 'vue'
import type { PetMessage } from '@arcadia-eternity/const'
import BattleSkillCard from './BattleSkillCard.vue'
import { knownSkills } from './commandDock'
import PortraitPet from './PortraitPet.vue'

const props = defineProps<{
  pet: PetMessage
  side?: string
  foe?: PetMessage
  interactive?: boolean
  expanded?: boolean
}>()
const emit = defineEmits<{ skill: [index: number] }>()
const moves = computed(() => knownSkills(props.pet))
</script>
<template>
  <section class="pet-details" :class="{ expanded }">
    <header><PortraitPet :pet="pet" :foe="foe" :side="side" /></header>
    <div class="read seer-scroll-compact">
      <div class="moves" v-if="moves.length">
        <BattleSkillCard
          v-for="(skill, index) in moves"
          :key="skill.id"
          :skill="skill"
          :expanded="expanded"
          :interactive="interactive"
          @click="interactive && emit('skill', index)"
        />
      </div>
      <p v-else>{{ pet.isUnknown ? '该精灵尚未出现过，信息未知' : '暂无已知技能' }}</p>
    </div>
  </section>
</template>
<style scoped>
.pet-details {
  color: #e4f6ff;
  font: 13px/1.55 var(--battle-body);
}
header {
  display: flex;
  align-items: center;
  gap: 11px;
  flex: none;
  margin: 0 6px 6px;
  padding: 0 var(--close-space, 0px) 6px 0;
  --portrait-size: 47px;
  border-bottom: 1px solid #20546b;
}
.read {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.moves {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.moves .seer-cut--gold {
  grid-column: 1/-1;
}
</style>

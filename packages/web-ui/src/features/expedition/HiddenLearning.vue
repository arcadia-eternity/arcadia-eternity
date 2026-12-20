<script setup lang="ts">
import { computed } from 'vue'
import { familyLearning, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import { skillName } from './labels'

const props = defineProps<{ content: ExpeditionContent; profile: Profile; species: string }>()
const locked = computed(() =>
  familyLearning(props.content, props.profile, props.species, skillName).filter(m => !m.unlocked),
)
</script>

<template>
  <details v-if="locked.length" class="learning">
    <summary>隐藏技能学习方式</summary>
    <div v-for="move in locked" :key="move.id">
      <strong>{{ skillName(move.id) }}</strong>
      <p v-for="condition in move.formHints" :key="condition.species + condition.hint">
        {{ content.world?.name(condition.species) }} · {{ condition.hint }}
      </p>
      <p v-if="move.hint">{{ move.hint }}</p>
    </div>
  </details>
</template>

<style scoped>
.learning summary {
  cursor: pointer;
  font-weight: 700;
}
.learning div {
  margin-block: 0.6rem;
}
.learning p {
  margin: 0.2rem 0;
  line-height: 1.45;
}
</style>

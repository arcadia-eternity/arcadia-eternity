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
    <summary>隐藏技能学习方式<span v-if="$slots.default && locked.some(m => m.candyPrice)"> · 糖果解锁</span></summary>
    <div v-for="move in locked" :key="move.id">
      <strong>{{ skillName(move.id) }}</strong>
      <small v-if="move.forms && content.world"> · {{ move.forms.map(content.world.name).join('、') }}专属</small>
      <p v-for="condition in move.conditions" :key="condition">{{ condition }}</p>
      <p v-if="move.hint">{{ move.hint }}</p>
      <slot v-if="move.candyPrice" :skill="move.id" :price="move.candyPrice">
        <p>组建队伍时可用 {{ move.candyPrice }} 颗糖果解锁</p>
      </slot>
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

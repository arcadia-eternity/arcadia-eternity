<script setup lang="ts">
import { computed } from 'vue'
import ContentDescription from '@/components/ContentDescription'
import { useGameDataStore } from '@/stores/gameData'
import ExpeditionMark from './ExpeditionMark.vue'
import { emblemDescription } from './labels'

const props = defineProps<{ abilities: readonly string[]; emblems: readonly string[] }>()
const groups = computed(() => [
  ...(props.abilities.length ? [{ label: '特性', ids: props.abilities }] : []),
  { label: '纹章', ids: props.emblems },
])
const data = useGameDataStore()
</script>

<template>
  <div class="traits">
    <div v-for="group in groups" :key="group.label">
      {{ group.label }} <span v-if="!group.ids.length">无</span>
      <template v-for="id in group.ids" :key="id">
        <ExpeditionMark :id="id" />
        <ContentDescription
          namespace="mark"
          :content-id="id"
          :fallback="emblemDescription(id)"
          :context="{ mark: data.getMark(id) }"
          :mark-reference="ExpeditionMark"
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.traits {
  margin: 8px 0;
  display: grid;
  gap: 0.75rem;
  overflow-wrap: anywhere;
}
.traits .content-description {
  margin-top: 0.2rem;
  color: #d1e2ef;
  font-size: 0.92em;
  line-height: 1.5;
}
</style>

<script setup lang="ts">
import { score, duration } from './statistics'
import { computed, ref } from 'vue'
import { journeyKey, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import ArchiveRunSheet from './ArchiveRunSheet.vue'

const props = defineProps<{ content: ExpeditionContent; profile: Profile; initial?: string }>()
const world = props.content.world!
const selected = ref(props.initial)
const record = computed(
  () => props.profile.history.find(r => journeyKey(r) === selected.value) ?? props.profile.history[0],
)
</script>
<template>
  <div v-if="!record" class="book-empty">暂无已结束的远征</div>
  <div v-else class="book-spread book-runs">
    <div class="book-log seer-scroll" role="group" aria-label="已结束的远征">
      <button
        class="seer-tab"
        v-for="r in profile.history"
        :key="journeyKey(r)"
        :aria-pressed="r === record"
        @click="selected = journeyKey(r)"
      >
        <span>第 {{ r.serial + 1 }} 次 · {{ world.story(r.story).title }}</span>
        <strong>{{ r.cleared ? '通关' : r.wins - (r.peacefulStops ?? 0) + ' 胜' }}</strong><small
          >{{ score(r).total }} 分 · {{ duration(r.statistics?.elapsed) }}</small
        >
      </button>
    </div>
    <ArchiveRunSheet :key="journeyKey(record)" :record="record" :content="content" />
  </div>
</template>

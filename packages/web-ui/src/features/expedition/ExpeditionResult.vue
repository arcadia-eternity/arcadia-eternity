<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import './archive.css'
import { computed, onMounted, ref } from 'vue'
import { ArrowLeft, Trophy } from '@element-plus/icons-vue'
import { journeyKey, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import ArchiveRunSheet from './ArchiveRunSheet.vue'
import RoadVignette from './RoadVignette.vue'
import VictoryNews from './VictoryNews.vue'
import { storyCue } from './roadScene'

const props = defineProps<{ current: Journey; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ returnToCamp: [] }>()
const dialog = ref<HTMLDialogElement>()
const run = computed(() => props.current.run)
const record = computed(() => {
  const key = journeyKey(run.value)
  return props.current.profile.history.find(r => journeyKey(r) === key)
})
const cleared = computed(() => run.value.phase.kind === 'cleared')
const title = computed(() => (cleared.value ? '远征成功' : '远征结束'))
const story = computed(() => props.content.world!.story(run.value.story).title)
const victories = computed(() => run.value.wins - (run.value.peacefulStops ?? 0))
const epilogue = computed(() => (cleared.value ? storyCue(run.value.story, run.value.wins) : undefined))

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="battle-theme field-book expedition-result" :aria-label="title" @cancel.prevent>
      <header>
        <SeerButton variant="reflect" :disabled="busy" @click="emit('returnToCamp')">
          <ArrowLeft />返回营地
        </SeerButton>
        <h1><Trophy v-if="cleared" aria-hidden="true" />{{ title }}</h1>
      </header>
      <div class="book-spread book-runs">
        <aside class="book-sheet result-overview seer-scroll seer-display">
          <h2>{{ story }}</h2>
          <p>{{ victories }} 胜</p>
          <RoadVignette v-if="epilogue" :scene="epilogue.scene" :title="story" :text="epilogue.line" />
          <VictoryNews :run="run" :content="content" />
        </aside>
        <ArchiveRunSheet v-if="record" :record="record" :content="content" />
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.expedition-result header h1 {
  display: flex;
  align-items: center;
  gap: 0.35em;
  margin: 0;
  font: 1.25em var(--seer-title);
  color: #ffdf84;
}
.result-overview {
  display: grid;
  align-content: start;
  gap: 0.6em;
}
.result-overview :deep(.news) {
  display: grid;
}
.result-overview :deep(.news li) {
  white-space: normal;
}
@container (width < 700px) {
  .expedition-result .book-runs {
    grid-template-rows: fit-content(36%) minmax(0, 1fr);
  }
}
</style>

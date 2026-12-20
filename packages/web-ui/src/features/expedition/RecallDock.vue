<script setup lang="ts">
import { computed, ref } from 'vue'
import { recallWindow, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import ExpeditionBag from './ExpeditionBag.vue'
import BagMoves from './BagMoves.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'

const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const panel = computed(() => recallWindow(props.content, props.current))
const open = ref(true)
function closeEditor() {
  open.value = false
}
function apply(action: Parameters<typeof panel.value.actions.execute>[0]) {
  const { actions } = panel.value
  if (!actions.canExecute(action)) return
  actions.execute(action)
  closeEditor()
  emit('change', actions.checkpoint.state)
}
</script>

<template>
  <section class="exp-dock recall-dock" aria-label="回忆招式">
    <button type="button" @click="open = true">{{ panel.member.name }} · 回忆招式（{{ panel.remaining }} 次）</button>
    <button type="button" @click="apply(panel.stop())">结束回忆</button>
    <ExpeditionSelection
      v-if="open"
      :title="panel.member.name + ' · 回忆 ' + panel.remaining + ' 次'"
      @close="closeEditor"
    >
      <ExpeditionBag :run="current.run" :member="panel.member" locked>
        <BagMoves
          :content="content"
          :member="panel.member"
          :options="panel.choices"
          confirm="recall"
          @equip="(move, old) => apply(panel.learn(move, old || null))"
        />
      </ExpeditionBag>
    </ExpeditionSelection>
  </section>
</template>

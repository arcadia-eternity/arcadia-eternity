<script setup lang="ts">
import { computed, ref } from 'vue'
import { recallWindow, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import ExpeditionBag from './ExpeditionBag.vue'
import BagMoves from './BagMoves.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'

const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const panel = computed(() => recallWindow(props.content, props.current))
const transfer = computed(() => props.current.run.recall?.transfer)
const title = computed(
  () =>
    panel.value.member.name + (transfer.value ? ' · 学习队友招式' : ' · 回忆招式（' + panel.value.remaining + ' 次）'),
)
const open = ref(true)
function back() {
  if (props.current.run.recall?.pending) return apply(panel.value.stop())
  open.value = false
}
function apply(action: Parameters<typeof panel.value.actions.execute>[0]) {
  const { actions } = panel.value
  if (!actions.canExecute(action)) return
  actions.execute(action)
  open.value = false
  emit('change', actions.checkpoint.state)
}
</script>

<template>
  <section class="exp-dock recall-dock seer-scroll seer-window seer-window--metal" :aria-label="title">
    <button class="seer-btn seer-btn--hero" type="button" @click="open = true">{{ title }}</button>
    <button class="seer-btn seer-btn--clear" type="button" @click="apply(panel.stop())">
      {{ transfer ? '放弃传授（消耗道具）' : '结束回忆' }}
    </button>
    <ExpeditionSelection v-if="open" :title="title" @close="back">
      <ExpeditionBag :run="current.run" :member="panel.member" locked>
        <BagMoves
          :content="content"
          :member="panel.member"
          :options="panel.choices"
          :confirm="transfer ? 'transfer' : 'recall'"
          @equip="(move, old) => apply(panel.learn(move, old || null))"
        />
      </ExpeditionBag>
    </ExpeditionSelection>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Trophy } from '@element-plus/icons-vue'
import {
  continueOrdinaryEncounter,
  journey,
  marketWindow,
  refreshMarket,
  type ExpeditionContent,
  type Campaign,
  type Journey,
} from '@arcadia-eternity/expedition'
import VictoryNews from './VictoryNews.vue'
import MarketDock from './MarketDock.vue'
import RecallDock from './RecallDock.vue'
import RoadDock from './RoadDock.vue'
import RoadVignette from './RoadVignette.vue'
import { eventScene, storyCue } from './roadScene'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ campaign: Campaign; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ change: [next: Campaign]; pause: [] }>()
const current = computed(() => journey(props.campaign))
const run = computed(() => current.value.run)
const victories = computed(() => run.value.wins - (run.value.peacefulStops ?? 0))
const epilogue = computed(() =>
  run.value.phase.kind === 'cleared' ? storyCue(run.value.story, run.value.wins) : undefined,
)

const marketOpen = computed(() => run.value.phase.kind === 'reward' && !run.value.recall)
const merchantOpen = computed(() => run.value.phase.kind === 'reward' && run.value.phase.merchant === true)
const readingClue = ref(false)
const clue = computed(() => (marketOpen.value ? marketWindow(props.content, current.value).clue : undefined))
watch(
  () => props.campaign,
  () => {
    readingClue.value = false
  },
)
function takeClue() {
  const market = marketWindow(props.content, current.value)
  const action = market.track()
  if (!market.actions.canExecute(action)) return
  market.actions.execute(action)
  readingClue.value = false
  finishMarketOrRecall(market.actions.checkpoint.state)
}
const roadPreview = computed(() => {
  if (!marketOpen.value) return current.value
  const market = marketWindow(props.content, current.value)
  market.actions.execute(market.pass())
  return market.actions.checkpoint.state
})

function finishMarketOrRecall(next: Journey) {
  emit('change', continueOrdinaryEncounter(props.content, next))
}

function leaveSupply() {
  emit('change', roadPreview.value)
}

function changeRoad(next: Journey) {
  if (!marketOpen.value || next.run.phase.kind === 'battle' || next.run.wins !== run.value.wins) {
    emit('change', next)
    return
  }
  // Keep the active reward and shop while editing the team or resolving an event on this slot.
  emit(
    'change',
    refreshMarket(props.content, {
      ...next,
      run: { ...next.run, phase: run.value.phase },
    }),
  )
}
</script>
<template>
  <section class="exp-interlude" :inert="busy">
    <button
      v-if="run.phase.kind === 'reward' || run.phase.kind === 'road'"
      class="pause-expedition"
      @click="emit('pause')"
    >
      返回营地
    </button>
    <RecallDock v-if="run.recall" :current="current" :content="content" @change="finishMarketOrRecall" />
    <RoadVignette
      v-else-if="readingClue && clue"
      conversation
      :scene="eventScene('trace-grass', undefined, undefined, run.path?.at(-1))"
      :title="clue.title"
      :text="clue.detail"
      data-testid="expedition-clue-dialogue"
    >
      <div class="exp-options clue-options">
        <button type="button" @click="takeClue">用本次奖励换取线索</button>
        <button type="button" @click="readingClue = false">返回补给</button>
      </div>
    </RoadVignette>
    <div
      v-else-if="marketOpen || run.phase.kind === 'road'"
      class="interlude-layout"
      :class="{ 'with-market': marketOpen && !merchantOpen }"
    >
      <div v-if="marketOpen" class="market-column">
        <MarketDock
          v-if="!merchantOpen"
          :content="content"
          :current="current"
          @change="finishMarketOrRecall"
          @open-clue="readingClue = true"
        />
        <MarketDock :content="content" :current="current" shop @change="finishMarketOrRecall" />
      </div>
      <RoadDock
        v-if="!merchantOpen"
        :content="content"
        :current="roadPreview"
        :supply-open="marketOpen"
        @change="changeRoad"
        @leave-supply="leaveSupply"
      />
    </div>
    <div v-else-if="run.phase.kind === 'failed' || run.phase.kind === 'cleared'" class="voyage-center summary">
      <h2>
        <Trophy v-if="run.phase.kind === 'cleared'" />{{ run.phase.kind === 'cleared' ? '远征成功' : '远征结束' }}
      </h2>
      <RoadVignette
        v-if="epilogue"
        class="epilogue"
        :scene="epilogue.scene"
        :title="content.world!.story(run.story).title + ' · ' + victories + ' 胜'"
        :text="epilogue.line"
      />
      <p v-else>
        {{ content.world!.story(run.story).title }} · <strong>{{ victories }} 胜</strong>
      </p>
      <ul class="finishers">
        <li v-for="m in run.team" :key="m.id">
          <PartnerArt :species="m.species" />
          <b>{{ m.name }}</b><small>Lv.{{ m.level }}</small>
        </li>
      </ul>
      <VictoryNews :run="run" :content="content" />
      <button class="go" @click="emit('change', { ...campaign, run: null })">返回营地</button>
    </div>
  </section>
</template>
<style scoped>
.exp-interlude .pause-expedition {
  align-self: flex-start;
  flex: none;
  margin-bottom: 8px;
  padding: 6px 12px;
  background: #091c36ed;
}

.exp-interlude {
  font-size: clamp(15px, 1.35cqw, 21px);
  line-height: 1.4;
  z-index: 5;
  box-sizing: border-box;
  padding: clamp(12px, 3cqw, 48px);
  overflow: auto;
  background: linear-gradient(180deg, #06132085, #06132030 62%, #06132055);
  --interlude-panel: #0b1b2ba6;
  --interlude-line: #d7ebff55;
}
.clue-options {
  margin-top: 0.65em;
}
.interlude-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(12px, 2cqw, 32px);
  width: 100%;
  max-width: 1500px;
  align-items: start;
}
.market-column {
  display: grid;
  min-width: 0;
  gap: clamp(12px, 2cqw, 24px);
}
.interlude-layout.with-market {
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
}
.exp-interlude :deep(.exp-dock) {
  flex: none;
  max-height: none;
  overflow: visible;
  min-width: 0;
  gap: clamp(10px, 1.5cqh, 18px);
  padding: clamp(12px, 2cqw, 28px);
  background: var(--interlude-panel);
  border: 1px solid var(--interlude-line);
  border-radius: 18px;
  box-shadow: 0 12px 36px #0003;
  backdrop-filter: blur(9px);
  -webkit-backdrop-filter: blur(9px);
}
@container (width < 780px) {
  .interlude-layout.with-market {
    grid-template-columns: minmax(0, 1fr);
  }
  .interlude-layout.with-market :deep(.itinerary) {
    grid-row: 1;
  }
}
.exp-interlude :deep(.exp-dock header) {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.exp-interlude :deep(.exp-dock header h2) {
  font-size: 1.38em;
}
.exp-interlude :deep(.exp-dock header button) {
  padding-inline: 14px;
}
.exp-interlude :deep(.exp-dock footer) {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.epilogue {
  width: min(920px, 95%);
  flex: none;
  text-align: left;
}
.summary {
  overflow: auto;
  justify-content: safe center;
  gap: 3cqh;
  background: linear-gradient(#08162b95, #071933ed);
}
.summary :deep(.news) {
  max-width: 90%;
  flex: none;
  justify-content: safe center;
}
.summary h2 {
  display: flex;
  align-items: center;
  gap: 0.35em;
  font-size: clamp(32px, 5cqw, 80px);
  color: var(--battle-gold);
  text-shadow: 0 0.1em 0.22em #000b;
}
.summary svg {
  width: 1.1em;
  height: 1.1em;
}
.summary strong {
  color: var(--battle-cyan);
}
.finishers {
  display: flex;
  align-items: end;
  justify-content: center;
  flex-wrap: wrap;
  width: 100%;
  gap: 14px;
}
.finishers li {
  width: min(14%, 210px);
}
.finishers .partner-art {
  height: min(25cqh, 16cqw);
}
.finishers small {
  display: block;
  color: var(--battle-cyan);
}
@container (width<650px) {
  .exp-interlude :deep(.exp-dock header h2) {
    font-size: 1.13em;
  }
  .exp-interlude :deep(.exp-dock header button) {
    padding-inline: 8px;
  }
  .finishers li {
    width: 28%;
  }
  .finishers .partner-art {
    height: min(14cqh, 24cqw);
  }
}
</style>

<script setup lang="ts">
import GameSettings from '@/components/battle/GameSettings.vue'
import { computed } from 'vue'
import { Coin, Present } from '@element-plus/icons-vue'
import {
  journey,
  marketWindow,
  roadWindow,
  type ExpeditionContent,
  type Campaign,
  type Journey,
} from '@arcadia-eternity/expedition'
import VictoryNews from './VictoryNews.vue'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { modifierTitle } from './labels'
import MarketDock from './MarketDock.vue'
import RecallDock from './RecallDock.vue'
import ArenaDesk from './ArenaDesk.vue'
import RoadDock from './RoadDock.vue'
import ExpeditionResult from './ExpeditionResult.vue'
const props = defineProps<{ campaign: Campaign; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ change: [next: Campaign]; pause: [] }>()
const current = computed(() => journey(props.campaign))
const run = computed(() => current.value.run)
const effects = computed(() => props.content.rewards.modifierViews(run.value).filter(m => m.group === 'temporary'))
const market = computed(() =>
  run.value.phase.kind === 'reward' ? marketWindow(props.content, current.value) : undefined,
)
const marketOpen = computed(() => !!market.value && !run.value.recall)
const merchantOpen = computed(() => run.value.phase.kind === 'reward' && run.value.phase.merchant === true)
const showRoad = computed(
  () => !run.value.arena && (run.value.phase.kind === 'reward' || run.value.phase.kind === 'road'),
)
const roadPreview = computed(() => {
  if (market.value) return market.value.previewRoad()
  return run.value.recall ? { ...current.value, run: { ...run.value, recall: undefined } } : current.value
})

function finishMarketOrRecall(next: Journey) {
  emit('change', next)
}

function leaveSupply() {
  const supply = market.value
  if (!supply || !marketOpen.value) return
  supply.actions.execute(supply.pass())
  emit('change', supply.actions.checkpoint.state)
}

function chooseArena(key: string) {
  if (props.busy) return
  const { actions, choose } = roadWindow(props.content, current.value)
  actions.execute(choose(key))
  emit('change', actions.checkpoint.state)
}

function changeRoad(next: Journey) {
  if (run.value.recall) return
  emit('change', market.value ? market.value.changeRoad(next) : next)
}
</script>
<template>
  <section class="exp-interlude" :inert="busy">
    <ArenaDesk v-if="run.arena" :run="run" :busy="busy" @choose="chooseArena" />
    <div v-else-if="showRoad" class="road-tools">
      <button class="pause-expedition" @click="emit('pause')">返回营地</button><GameSettings />
      <span v-for="effect in effects" :key="effect.id" class="modifier">
        <ItemIcon :icon="rewardIcon(effect.icon)" />
        <span>
          <strong>{{ modifierTitle(effect) }}</strong>
          <small>{{ effect.detail }}</small>
        </span>
      </span>
    </div>
    <div v-if="showRoad" class="interlude-layout" :class="{ 'merchant-open': merchantOpen }">
      <MarketDock v-if="market && marketOpen" :content="content" :market="market" @change="finishMarketOrRecall" />
      <div v-else-if="run.wins" class="exp-dock settled-supply">
        <header>
          <h2><Present />战后补给</h2>
          <strong><Coin />{{ run.coins }} 赛尔豆</strong>
          <VictoryNews :run="run" :content="content" omit-moves />
        </header>
      </div>
      <RoadDock
        v-if="!merchantOpen"
        :content="content"
        :current="roadPreview"
        :busy="busy"
        :recalling="!!run.recall"
        :supply-open="marketOpen"
        @change="changeRoad"
        @leave-supply="leaveSupply"
      >
        <RecallDock v-if="run.recall" :current="current" :content="content" @change="finishMarketOrRecall" />
      </RoadDock>
    </div>
    <ExpeditionResult
      v-else-if="run.phase.kind === 'failed' || run.phase.kind === 'cleared'"
      :key="run.serial"
      :current="current"
      :content="content"
      :busy="busy"
      @return-to-camp="emit('change', { ...campaign, run: null })"
    />
  </section>
</template>
<style scoped>
.road-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  flex: none;
  margin-bottom: 8px;
}
.modifier {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.2em 0.65em 0.2em 0.35em;
  border-radius: 8px;
  background: #091c36ed;
  color: var(--battle-gold);
  font-size: 0.9em;
}
.modifier small {
  display: block;
  color: #d7ebff;
}
.exp-interlude .pause-expedition {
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
.interlude-layout {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  grid-template-rows: minmax(0, 1fr);
  gap: clamp(12px, 2cqw, 32px);
  width: 100%;
  height: 100%;
  max-width: 1500px;
  min-height: 0;
}
.interlude-layout.merchant-open {
  grid-template-columns: minmax(0, 1fr);
}
.interlude-layout :deep(.itinerary) {
  grid-column: 2;
}
.settled-supply {
  align-content: start;
}
.settled-supply :is(h2, strong) {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.settled-supply strong {
  margin-inline-start: auto;
}
.settled-supply svg {
  width: 1em;
  height: 1em;
}
.exp-interlude :deep(.exp-dock) {
  flex: none;
  height: 100%;
  max-height: 100%;
  overflow: auto;
  min-width: 0;
  min-height: 0;
  gap: clamp(10px, 1.5cqh, 18px);
  padding: clamp(12px, 2cqw, 28px);
  background: var(--interlude-panel);
  border: 1px solid var(--interlude-line);
  border-radius: 18px;
  box-shadow: 0 12px 36px #0003;
  backdrop-filter: blur(9px);
  -webkit-backdrop-filter: blur(9px);
}
.exp-interlude :deep(.recall-dock) {
  height: auto;
  max-height: none;
}
@supports not (container-type: size) {
  @media (max-width: 779px) {
    .exp-interlude {
      padding: 12px;
      font-size: 15px;
    }
    .interlude-layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
      height: auto;
      flex: none;
      gap: 12px;
    }
    .interlude-layout :deep(.exp-dock) {
      padding: 12px;
    }
    .interlude-layout :deep(.itinerary) {
      grid-column: 1;
      height: auto;
      overflow: visible;
    }
    .interlude-layout :deep(.itinerary-body) {
      overflow: visible;
      overscroll-behavior: auto;
    }
    .interlude-layout :deep(.market) {
      height: min(70vh, 620px);
    }
  }
}
@container (width < 780px) {
  .interlude-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    height: auto;
    flex: none;
  }
  .interlude-layout :deep(.itinerary) {
    grid-column: 1;
    height: auto;
    overflow: visible;
  }
  /* The stacked layout scrolls as a single page, including the party and notices. */
  .interlude-layout :deep(.itinerary-body) {
    overflow: visible;
    overscroll-behavior: auto;
  }
  .interlude-layout :deep(.market) {
    height: min(70cqh, 620px);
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
@container (width < 650px) {
  .exp-interlude :deep(.exp-dock header h2) {
    font-size: 1.13em;
  }
  .exp-interlude :deep(.exp-dock header button) {
    padding-inline: 8px;
  }
}
</style>

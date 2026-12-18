<script setup lang="ts">
import { computed } from 'vue'
import { Trophy } from '@element-plus/icons-vue'
import { journey, type ExpeditionContent, type Campaign } from '@arcadia-eternity/expedition'
import VictoryNews from './VictoryNews.vue'
import MarketDock from './MarketDock.vue'
import RecallDock from './RecallDock.vue'
import RoadDock from './RoadDock.vue'
import RoadVignette from './RoadVignette.vue'
import { storyCue } from './roadScene'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ campaign: Campaign; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ change: [next: Campaign] }>()
const current = computed(() => journey(props.campaign))
const run = computed(() => current.value.run)
const epilogue = computed(() =>
  run.value.phase.kind === 'cleared' ? storyCue(run.value.story, run.value.wins) : undefined,
)
</script>
<template>
  <section class="exp-interlude" :inert="busy">
    <PartnerArt
      v-if="run.phase.kind === 'road' && !run.recall"
      class="road-lead"
      :species="run.team.find(m => m.id === run.lead)!.species"
    />
    <RecallDock v-if="run.recall" :current="current" :content="content" @change="emit('change', $event)" />
    <MarketDock
      v-else-if="run.phase.kind === 'reward'"
      :content="content"
      :current="current"
      @change="emit('change', $event)"
    />
    <RoadDock
      v-else-if="run.phase.kind === 'road'"
      :content="content"
      :current="current"
      @change="emit('change', $event)"
    />
    <div v-else-if="run.phase.kind === 'failed' || run.phase.kind === 'cleared'" class="voyage-center summary">
      <h2>
        <Trophy v-if="run.phase.kind === 'cleared'" />{{ run.phase.kind === 'cleared' ? '远征成功' : '远征结束' }}
      </h2>
      <RoadVignette
        v-if="epilogue"
        class="epilogue"
        :scene="epilogue.scene"
        :title="content.world!.story(run.story).title + ' · ' + run.wins + ' 胜'"
        :text="epilogue.line"
      />
      <p v-else>
        {{ content.world!.story(run.story).title }} · <strong>{{ run.wins }} 胜</strong>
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
.exp-interlude {
  font-size: clamp(15px, 1.35cqw, 21px);
  line-height: 1.4;
  overflow: hidden;
}
:global(.battle-viewport .road-lead) {
  display: none;
}
.exp-interlude :deep(.exp-dock) {
  flex: none;
  gap: clamp(6px, 1.5cqh, 18px);
  padding: clamp(8px, 2.5cqh, 26px) clamp(10px, 4cqw, 68px);
  scrollbar-color: #639eb6 #0b1b30;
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

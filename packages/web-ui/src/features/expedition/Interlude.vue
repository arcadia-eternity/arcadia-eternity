<script setup lang="ts">
import { computed } from 'vue'
import { journey, type ExpeditionContent, type Campaign } from '@arcadia-eternity/expedition'
import MarketDock from './MarketDock.vue'
import RoadDock from './RoadDock.vue'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ campaign: Campaign; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ change: [next: Campaign] }>()
const current = computed(() => journey(props.campaign))
const run = computed(() => current.value.run)
</script>
<template>
  <section class="exp-interlude" :inert="busy">
    <PartnerArt
      v-if="run.phase.kind === 'road'"
      class="road-lead"
      :species="run.team.find(m => m.id === run.lead)!.species"
    />
    <MarketDock
      v-if="run.phase.kind === 'reward'"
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
    <div v-else-if="run.phase.kind === 'failed' || run.phase.kind === 'cleared'" class="voyage-center">
      <h2>{{ run.phase.kind === 'cleared' ? '远征成功' : '远征结束' }}</h2>
      <p>{{ run.wins }} 胜 · {{ content.world!.story(run.story).title }}</p>
      <p>{{ run.team.map(m => m.name).join('　') }}</p>
      <button class="go" @click="emit('change', { ...campaign, run: null })">返回营地</button>
    </div>
  </section>
</template>

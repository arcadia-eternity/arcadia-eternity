<script setup lang="ts">
import { computed } from 'vue'
import { initialFamilies } from '@arcadia-eternity/expedition'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import ExpeditionBattle from './ExpeditionBattle.vue'
import DepartureHall from './DepartureHall.vue'
import EggHall from './EggHall.vue'
import Interlude from './Interlude.vue'
import PartnerArt from './PartnerArt.vue'
import { useExpedition } from './useExpedition'
import './expedition.css'

const {
  view,
  busy,
  error,
  active,
  environment,
  saves,
  saved,
  encounter,
  campaign,
  fail,
  resume,
  reload,
  change,
  depart,
} = useExpedition()
const content = computed(() => environment.value?.content)
const { url } = useMediaImage(() =>
  content.value ? battleScene(mediaEnvironment(), 'background', 'bg:grass') : undefined,
)
</script>
<template>
  <main class="voyage battle-theme" :style="{ backgroundImage: url ? 'url(' + url + ')' : undefined }">
    <div v-if="error" class="voyage-center" role="alert">
      <p>{{ error }}</p>
      <button @click="reload">重新读取</button>
    </div>
    <div v-else-if="!environment || !content || !saves || !campaign || !saved" class="voyage-center" role="status">
      正在准备远征…
    </div>
    <div v-else-if="view === 'home'" class="voyage-home">
      <h1>阿卡迪亚<em>远征</em></h1>
      <div class="voyage-cast">
        <PartnerArt v-for="family in initialFamilies" :key="family" :species="content.family(family).starter" />
      </div>
      <div class="depart-actions">
        <button v-if="campaign.run" class="go" @click="resume">
          {{ active ? '继续远征' : '查看结算' }}<small>{{ campaign.run.wins }} / 60</small>
        </button>
        <button v-else class="go" @click="view = 'party'">组建队伍</button>
        <button v-if="!campaign.run" @click="view = 'hatchery'">
          精元扭蛋机 <small v-if="campaign.profile.eggs.length">{{ campaign.profile.eggs.length }}</small>
        </button>
      </div>
    </div>
    <DepartureHall
      v-else-if="view === 'party'"
      :profile="campaign.profile"
      :content="content"
      :busy="busy"
      @back="view = 'home'"
      @depart="depart"
      @profile="change({ ...campaign, profile: $event })"
    />
    <EggHall
      v-else-if="view === 'hatchery'"
      :profile="campaign.profile"
      :content="content"
      :busy="busy"
      @back="view = 'home'"
      @profile="change({ ...campaign, profile: $event })"
    />
    <ExpeditionBattle
      v-else-if="encounter"
      :key="encounter.sequence"
      :environment="environment"
      :saves="saves"
      :initial="encounter"
      @saved="saved = $event"
      @error="fail"
    >
      <template #settled><Interlude :campaign="campaign" :content="content" :busy="busy" @change="change" /></template>
    </ExpeditionBattle>
    <Interlude v-else :campaign="campaign" :content="content" :busy="busy" @change="change" />
  </main>
</template>

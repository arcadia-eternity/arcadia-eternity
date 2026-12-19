<script setup lang="ts">
import { expeditionArt, loadExpeditionArt } from './expeditionArt'
import { computed, onMounted } from 'vue'
import { ArrowLeft, ArrowRightBold } from '@element-plus/icons-vue'
import { initialFamilies } from '@arcadia-eternity/expedition'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import ExpeditionBattle from './ExpeditionBattle.vue'
import DepartureHall from './DepartureHall.vue'
import EggHall from './EggHall.vue'
import ArchiveButton from './ArchiveButton.vue'
import CloudArchive from './CloudArchive.vue'
import Interlude from './Interlude.vue'
import PartnerArt from './PartnerArt.vue'
import { useExpedition } from './useExpedition'
import { createDevSaveStore, useExpeditionConsole } from './expeditionConsole'
import { useVoyageMedia } from './useVoyageMedia'
import { journeyBackdrop } from './roadScene'
import './expedition.css'

const debug =
  import.meta.env.DEV &&
  import.meta.env.MODE !== 'expedition-toy' &&
  new URLSearchParams(window.location.search).get('expeditionDev') === '1'
const expedition = useExpedition(debug ? createDevSaveStore : undefined)
if (debug) useExpeditionConsole(expedition)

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
} = expedition
onMounted(() => {
  void loadExpeditionArt().catch(error => console.warn('远征素材包加载失败', error))
})
const hasLobby = import.meta.env.MODE !== 'expedition-toy'
const content = computed(() => environment.value?.content)
useVoyageMedia(
  () => content.value,
  () => (view.value === 'journey' && !error.value ? campaign.value : undefined),
)
const { url: backdrop } = useMediaImage(() => {
  if (!content.value) return
  const grass = () => battleScene(mediaEnvironment(), 'background', 'bg:grass')
  return view.value === 'journey' && !encounter.value
    ? (expeditionArt(journeyBackdrop(campaign.value?.run?.path?.at(-1))) ?? grass())
    : grass()
})
const companions = computed(() => {
  const run = campaign.value?.run
  if (!run) return initialFamilies.slice(0, 3).map(f => content.value!.family(f).starter)
  const members = [...run.team].sort((a, b) => Number(b.id === run.lead) - Number(a.id === run.lead)).slice(0, 3)
  if (members.length === 3) [members[0], members[1]] = [members[1], members[0]]
  return members.map(m => m.species)
})
</script>
<template>
  <main
    class="voyage battle-theme"
    :data-camp="!error && !!campaign && view !== 'journey' ? '' : undefined"
    :style="{ backgroundImage: backdrop ? 'url(' + backdrop + ')' : undefined }"
  >
    <div v-if="error" class="voyage-center" role="alert">
      <p>{{ error }}</p>
      <button @click="reload">重新读取</button>
    </div>
    <div v-else-if="!environment || !content || !saves || !campaign || !saved" class="voyage-center" role="status">
      正在准备远征…
    </div>
    <div v-else-if="view === 'home'" class="voyage-home">
      <router-link v-if="hasLobby" to="/" class="camp-exit"><ArrowLeft />返回大厅</router-link>
      <CloudArchive v-if="!debug" :content="content" :local="saved" :store="saves" @restored="saved = $event" />
      <ArchiveButton :content="content" :profile="campaign.profile" />
      <h1>阿卡迪亚<em>远征</em></h1>
      <div class="voyage-cast">
        <PartnerArt v-for="(species, i) in companions" :key="i" :species="species" />
      </div>
      <div class="depart-actions">
        <button v-if="campaign.run" class="go start" @click="resume">
          {{ active ? '继续远征' : '查看结算' }}<small>{{ campaign.run.wins }} / 60</small>
        </button>
        <button v-else class="go start" @click="view = 'party'">组建队伍 <ArrowRightBold aria-hidden="true" /></button>
        <button v-if="!campaign.run" @click="view = 'hatchery'">
          精元扭蛋机
          <small v-if="campaign.profile.eggs.length" aria-hidden="true">{{ campaign.profile.eggs.length }}</small>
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
      settled-target=".voyage"
      :initial="encounter"
      @saved="saved = $event"
      @error="fail"
    >
      <template #settled><Interlude :campaign="campaign" :content="content" :busy="busy" @change="change" /></template>
    </ExpeditionBattle>
    <Interlude v-else :campaign="campaign" :content="content" :busy="busy" @change="change" />
  </main>
</template>

<style scoped>
/* Keep navigation available during battle, loading and errors. */
:global(.site-navigation:has(~ main > .voyage[data-camp])),
:global(.site-navigation:has(~ main > .voyage > .exp-interlude)) {
  display: none;
}
.camp-exit,
.voyage-home button.start {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.camp-exit {
  position: absolute;
  top: max(12px, 3cqh);
  left: max(12px, 3cqw);
  padding: 8px 12px;
  min-height: 44px;
  font-weight: 700;
  background: #091c36cf;
  border: 1px solid #81a8c8;
  border-radius: 9px;
  color: #fff;
  text-decoration: none;
}
.voyage-home :deep(.camp-guide) {
  position: absolute;
  top: max(12px, 3cqh);
  right: max(12px, 3cqw);
  padding-inline: 10px;
  background: #091c36cf;
}
.voyage-home :deep(button.camp-cloud) {
  left: calc(max(12px, 3cqw) + 120px);
}
.camp-exit:hover {
  background: #133555;
}
.camp-exit:focus-visible {
  outline: 3px solid var(--battle-gold);
}
.camp-exit svg,
.start svg {
  width: 1em;
  height: 1em;
}
.voyage-home .depart-actions {
  flex-direction: column;
  gap: clamp(12px, 2cqh, 26px);
}
.voyage-home .depart-actions button {
  min-width: clamp(212px, 21cqw, 320px);
}
.voyage-home .voyage-cast {
  height: min(43cqh, 58cqw);
}
.voyage-home .voyage-cast:has(:only-child) .partner-art {
  width: 75%;
  height: 100%;
}
@container (height < 530px) {
  .voyage-home .depart-actions {
    flex-direction: row;
  }
  .voyage-home .depart-actions button {
    min-width: 0;
    padding: 6px 20px;
  }
  .voyage-home .voyage-cast {
    height: 42cqh;
  }
  .voyage-home h1 {
    font-size: min(6cqw, 12cqh);
  }
}
@container (width < 950px) and (height < 530px) {
  .voyage-home {
    padding-top: 56px;
  }
  .voyage-home .voyage-cast {
    height: 32cqh;
  }
  .voyage-home .depart-actions button {
    padding-inline: 10px;
  }
}
</style>

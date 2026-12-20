<script setup lang="ts">
import GameSettings from '@/components/battle/GameSettings.vue'
import { expeditionArt, loadExpeditionArt } from './expeditionArt'
import { computed, provide, onMounted } from 'vue'
import { ArrowLeft, ArrowRightBold } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'
import { expeditionSaveLimit, standardLength } from '@arcadia-eternity/expedition'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import ExpeditionBattle from './ExpeditionBattle.vue'
import DepartureHall from './DepartureHall.vue'
import EggHall from './EggHall.vue'
import ArchiveButton from './ArchiveButton.vue'
import CloudArchive from './CloudArchive.vue'
import Interlude from './Interlude.vue'
import { useExpedition } from './useExpedition'
import { createDevSaveStore, expeditionDeveloperMode, useExpeditionConsole } from './expeditionConsole'
import MediaPreloadIndicator from '@/components/MediaPreloadIndicator.vue'
import NowPlaying from './NowPlaying.vue'
import { useVoyageAudio } from './voyageAudio'
import { useVoyageMedia } from './useVoyageMedia'
import { journeyBackdrop } from './roadScene'
import './expedition.css'

const debug =
  import.meta.env.DEV &&
  import.meta.env.MODE !== 'expedition-toy' &&
  new URLSearchParams(window.location.search).get('expeditionDev') === '1'
provide(expeditionDeveloperMode, debug)
const expedition = useExpedition(debug ? createDevSaveStore : undefined)
if (debug) useExpeditionConsole(expedition)

const {
  view,
  loading,
  busy,
  error,
  slots,
  environment,
  saves,
  saved,
  encounter,
  campaign,
  fail,
  resume,
  abandon,
  pause,
  reload,
  incompatible,
  discard,
  change,
  depart,
} = expedition
onMounted(() => {
  void loadExpeditionArt().catch(error => console.warn('远征素材包加载失败', error))
})
const hasLobby = import.meta.env.MODE !== 'expedition-toy'
const content = computed(() => environment.value?.content)
const { notice, analyser, interact } = useVoyageAudio(
  () => view.value,
  () => campaign.value?.run,
  () => content.value,
)
useVoyageMedia(
  () => content.value,
  () => (view.value === 'journey' && !error.value ? campaign.value : undefined),
)
// Keep the road visible while the encounter prepares its own battlefield.
const roadArt = computed<string | undefined>(previous => {
  if (view.value !== 'journey') return
  const run = campaign.value?.run
  // The checkpoint changes before the encounter component mounts.
  if (previous && run?.phase.kind === 'battle') return previous
  return journeyBackdrop(run?.path?.at(-1))
})
const { url: backdrop } = useMediaImage(() => {
  if (!content.value) return
  if (roadArt.value) return expeditionArt(roadArt.value)
  return battleScene(mediaEnvironment(), 'background', 'bg:grass')
})
async function confirmDiscard() {
  const expected = incompatible.value
  if (!expected || busy.value) return
  try {
    await ElMessageBox.confirm('旧存档的图鉴、远征记录和所有探索进度将永久删除。', '删除旧存档', {
      confirmButtonText: '删除旧存档',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  await discard(expected)
}
async function confirmAbandon(serial: number) {
  const expected = saved.value
  if (!expected || busy.value) return
  try {
    await ElMessageBox.confirm(`远征 ${serial + 1} 的探索进度将永久删除。`, '放弃远征', {
      confirmButtonText: '放弃远征',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  await abandon(serial, expected)
}
</script>
<template>
  <main
    class="voyage battle-theme"
    @pointerover.capture="interact"
    @click.capture="interact"
    :data-hide-site-navigation="!error && !!(campaign || incompatible) ? '' : undefined"
    :style="{ backgroundImage: backdrop ? 'url(' + backdrop + ')' : undefined }"
  >
    <NowPlaying v-if="notice" :key="notice.id" :track="notice" :analyser="analyser" />
    <div v-if="error" class="voyage-center" role="alert">
      <p>{{ error }}</p>
      <button :disabled="busy" @click="reload">重新读取</button>
      <router-link v-if="hasLobby" to="/">返回大厅</router-link>
    </div>
    <div v-else-if="incompatible" class="voyage-home">
      <router-link v-if="hasLobby" to="/" class="camp-exit"><ArrowLeft />返回大厅</router-link>
      <h1><img src="@/assets/expedition.webp" alt="阿卡迪亚远征" /></h1>
      <ul class="expedition-slots" aria-label="探索存档">
        <li>
          <span>旧存档 · 版本不匹配</span>
          <button :disabled="busy" @click="confirmDiscard">删除旧存档</button>
        </li>
      </ul>
    </div>
    <div v-else-if="!environment || !content || !saves || !campaign || !saved" class="voyage-center" role="status">
      {{ loading.label }}… {{ loading.percent }}%
      <progress class="voyage-loading" :value="loading.percent" max="100" aria-label="远征加载进度" />
    </div>
    <div v-else-if="view === 'home'" class="voyage-home">
      <router-link v-if="hasLobby" to="/" class="camp-exit"><ArrowLeft />返回大厅</router-link>
      <MediaPreloadIndicator v-else persistent class="camp-preload" />
      <CloudArchive v-if="!debug" :content="content" :local="saved" :store="saves" @restored="saved = $event" />
      <div class="camp-tools">
        <ArchiveButton :content="content" :profile="campaign.profile" :run="campaign.run" /><GameSettings />
      </div>
      <h1><img src="@/assets/expedition.webp" alt="阿卡迪亚远征" /></h1>
      <div class="camp-menu">
        <ul v-if="slots.length" class="expedition-slots" aria-label="探索存档">
          <li v-for="{ run } in slots" :key="run.serial">
            <button class="resume" :disabled="busy" @click="resume(run.serial)">
              <span>远征 {{ run.serial + 1 }}</span>
              {{ ['cleared', 'failed'].includes(run.phase.kind) ? '查看结算' : '继续远征' }}
              <small>{{ run.wins }} / {{ standardLength }}</small>
              <ArrowRightBold aria-hidden="true" />
              <span class="track" aria-hidden="true"
                ><i :style="{ width: Math.min(100, (run.wins / standardLength) * 100) + '%' }"
              /></span>
            </button>
            <button :aria-label="`放弃远征 ${run.serial + 1}`" :disabled="busy" @click="confirmAbandon(run.serial)">
              放弃
            </button>
          </li>
        </ul>
        <div class="depart-actions">
          <button
            v-if="slots.length < expeditionSaveLimit"
            class="start"
            :class="{ go: !slots.length }"
            :disabled="busy"
            @click="view = 'party'"
          >
            组建队伍 <ArrowRightBold aria-hidden="true" />
          </button>
          <button :disabled="busy" @click="view = 'hatchery'">
            精元扭蛋机
            <small v-if="campaign.profile.eggs.length" aria-hidden="true">{{ campaign.profile.eggs.length }}</small>
          </button>
        </div>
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
      <template #settled
        ><Interlude :campaign="campaign" :content="content" :busy="busy" @change="change" @pause="pause"
      /></template>
    </ExpeditionBattle>
    <Interlude v-else :campaign="campaign" :content="content" :busy="busy" @change="change" @pause="pause" />
  </main>
</template>

<style scoped>
/* Keep navigation available during initial loading and errors. */
:global(.site-navigation:has(~ main > .voyage[data-hide-site-navigation])) {
  display: none;
}
.voyage-loading {
  width: min(65cqw, 280px);
  height: 12px;
  accent-color: var(--battle-cyan);
}
.camp-preload {
  position: absolute;
  top: max(12px, 3cqh);
  left: calc(max(12px, 3cqw) + 52px);
  z-index: 5;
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
.camp-tools {
  display: flex;
  gap: 8px;
  position: absolute;
  top: max(12px, 3cqh);
  right: max(12px, 3cqw);
}
@container (width < 470px) {
  .camp-tools :deep(.camp-guide span) {
    display: none;
  }
}
.voyage-home :deep(.camp-guide) {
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
.expedition-slots {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.expedition-slots li {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 8px;
  background: #091c36ed;
}
.expedition-slots button {
  min-height: 44px;
  padding: 6px 10px;
}

.voyage-home {
  box-sizing: border-box;
  padding: 72px 12px 24px;
  overflow-y: auto;
  justify-content: safe center;
  gap: clamp(20px, 7cqh, 72px);
}
.voyage-home h1 {
  flex: none;
  width: min(88cqw, 65cqh, 560px);
  margin: 0;
}
.camp-menu {
  display: grid;
  gap: 16px;
  width: min(100%, 420px);
}
.camp-menu li {
  grid-template-columns: 1fr auto;
  padding: 0;
  gap: 6px;
  background: none;
}
.camp-menu button.resume {
  display: grid;
  grid-template-columns: 1fr auto auto auto;
  text-align: left;
  align-items: center;
  gap: clamp(6px, 2cqw, 16px);
  padding: 12px;
  min-height: 58px;
  position: relative;
  overflow: hidden;
}
.resume small {
  color: var(--battle-cyan);
}
.resume svg {
  width: 14px;
}
.track {
  position: absolute;
  inset: auto 0 0;
  background: #ffffff24;
}
.track i {
  display: block;
  height: 4px;
  background: var(--battle-cyan);
}
.camp-menu .resume + button {
  background: #091c36e6;
  font-size: 14px;
}
.depart-actions {
  display: grid;
  gap: 12px;
}
.expedition-slots + .depart-actions:has(.start) {
  grid-template-columns: 1fr 1fr;
}
.depart-actions button {
  padding-inline: 8px;
  min-height: 50px;
}
.depart-actions small {
  color: var(--battle-gold);
}
@container (height < 530px) and (width > 640px) {
  .voyage-home:has(.camp-menu) {
    flex-direction: row;
    gap: 4cqw;
    padding-block: 64px 12px;
  }
  .voyage-home h1 {
    width: 36cqw;
  }
  .camp-menu {
    gap: 8px;
    flex: 0 1 420px;
    margin-block: auto;
  }
  .camp-menu button.resume {
    min-height: 46px;
  }
}
</style>

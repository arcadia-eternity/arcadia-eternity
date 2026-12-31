<script setup lang="ts">
import DebugExport from '@/components/DebugExport.vue'
import { revision, traceEvent, traceError, useDiagnosticSection } from '@/services/diagnostics'
import { distribution } from '@/services/mediaDistribution'
import { duration, date } from './statistics'
import { migrationWarning } from './migration'
import { version } from '../../../package.json'
import { isStaticMode } from '@/utils/env'
import GameSettings from '@/components/battle/GameSettings.vue'
import { switchSettingsKey } from '@/stores/gameSetting'
import SupportButton from '@/features/support/SupportButton.vue'
import { expeditionArt, loadExpeditionArt } from './expeditionArt'
import { prepareAppOffline } from '@/app/registerWorker'
import { computed, provide, onMounted, onUnmounted, shallowRef, watch, onErrorCaptured } from 'vue'
import { useIntervalFn, useTimestamp } from '@vueuse/core'
import { ArrowLeft, ArrowRightBold } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'
import {
  arenaAvailable,
  expeditionSaveLimit,
  lastDeparture,
  standardLength,
  type Run,
} from '@arcadia-eternity/expedition'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import ExpeditionBattle from './ExpeditionBattle.vue'
import ArenaExhibition from './ArenaExhibition.vue'
import PartnerArt from './PartnerArt.vue'
import { createExhibitionHistory, exhibitionOpen } from './exhibition'
import DepartureHall from './DepartureHall.vue'
import EggHall from './EggHall.vue'
import ArchiveButton from './ArchiveButton.vue'
import { useCloudSync } from './useCloudSync'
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

if (
  import.meta.env.PROD &&
  import.meta.env.VITE_BROWSER_ONLY === '1' &&
  import.meta.env.MODE === 'expedition-toy' &&
  !distribution.indexDigest
) {
  onMounted(() => {
    prepareAppOffline()
    window.addEventListener('online', prepareAppOffline)
  })
  onUnmounted(() => window.removeEventListener('online', prepareAppOffline))
}

const debug =
  import.meta.env.DEV &&
  import.meta.env.MODE !== 'expedition-toy' &&
  new URLSearchParams(window.location.search).get('expeditionDev') === '1'
provide(expeditionDeveloperMode, debug)
const expedition = useExpedition(debug ? createDevSaveStore : undefined)
if (debug) useExpeditionConsole(expedition)
const { manual, status: syncStatus, isAccount } = useCloudSync(expedition, debug)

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
  migrate,
  change,
  depart,
} = expedition
onMounted(() => {
  void loadExpeditionArt().catch(error => console.warn('远征素材包加载失败', error))
})
const hasLobby = import.meta.env.MODE !== 'expedition-toy'
const content = computed(() => environment.value?.content)
provide(
  switchSettingsKey,
  computed(() => environment.value?.switchSettings),
)
const now = useTimestamp({ scheduler: callback => useIntervalFn(callback, 1000) })
const showOpen = computed(() => exhibitionOpen(now.value) && !!content.value && arenaAvailable(content.value))
const showHistory = computed(() => saves.value && createExhibitionHistory(saves.value.owner))
const showRun = shallowRef<Run>()
function enterShow() {
  if (!busy.value && showOpen.value && exhibitionOpen(Date.now())) view.value = 'exhibition'
}
if (!hasLobby) onErrorCaptured(reason => traceError('vue', reason))
const phase = () => campaign.value?.run?.phase.kind
useDiagnosticSection('expedition', () => ({
  view: view.value,
  loading: !saved.value ? loading.value.label : undefined,
  error: !!error.value,
  busy: busy.value,
  migration: !!incompatible.value,
  revision: revision(content.value?.revision),
  sequence: saved.value?.sequence,
  slots: slots.value.length,
  phase: phase(),
  wins: campaign.value?.run?.wins,
  sync: syncStatus.value,
}))
watch(
  [view, phase, () => saved.value?.sequence],
  ([page, stage, sequence]) => traceEvent('expedition', { page, stage, sequence, wins: campaign.value?.run?.wins }),
  { immediate: true },
)

const { notice, analyser, interact } = useVoyageAudio(
  () => view.value,
  () => (view.value === 'exhibition' ? showRun.value : campaign.value?.run),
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
async function confirmMigration() {
  const expected = incompatible.value
  if (!expected || busy.value) return
  try {
    await ElMessageBox.confirm(migrationWarning(expected.losses) + '精灵蛋和图鉴将保留。', '迁移存档', {
      confirmButtonText: '迁移存档',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  await migrate(expected)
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
    :data-hide-app-update="!error && view !== 'home' ? '' : undefined"
    :style="{ backgroundImage: backdrop ? 'url(' + backdrop + ')' : undefined }"
  >
    <NowPlaying v-if="notice" :key="notice.id" :track="notice" :analyser="analyser" />
    <div v-if="error" class="voyage-center" role="alert">
      <p>{{ error }}</p>
      <button :disabled="busy" @click="reload">重新读取</button>
      <DebugExport />
      <router-link v-if="hasLobby" to="/">返回大厅</router-link>
    </div>
    <div v-else-if="incompatible" class="voyage-home">
      <div class="camp-tools"><GameSettings /></div>
      <router-link v-if="hasLobby" to="/" class="camp-exit"><ArrowLeft />返回大厅</router-link>
      <h1>
        <img src="@/assets/expedition.webp" alt="阿卡迪亚远征" />
        <small class="camp-version">v{{ version }}</small>
      </h1>
      <ul class="expedition-slots" aria-label="探索存档">
        <li>
          <span>旧存档 · 部分进度需要迁移</span>
          <button :disabled="busy" @click="confirmMigration">迁移存档</button>
        </li>
      </ul>
    </div>
    <div
      v-else-if="!environment || !content || !saves || !campaign || !saved"
      class="voyage-center launch"
      role="status"
    >
      <div class="camp-tools"><GameSettings /></div>
      <svg class="ridge" viewBox="0 0 1200 320" preserveAspectRatio="none" aria-hidden="true">
        <path
          fill="#175276"
          d="M0 0 160 104 246 61 430 186 518 153 600 210 737 124 800 148 970 38 1040 84 1200 0V320H0Z"
        />
        <path fill="#103756" d="M0 30 90 88 148 76 370 215 488 182 615 240 830 158 873 170 1090 54 1200 106V320H0Z" />
        <path fill="#08233d" d="M0 81 185 175 280 154 558 271 770 220 834 232 1040 142 1110 148 1200 93V320H0Z" />
        <path fill="#06182c" d="M0 166 140 202 180 193 410 260 690 290 970 228 1010 232 1200 158V320H0Z" />
      </svg>
      <img src="@/assets/expedition.webp" alt="阿卡迪亚远征" />
      <div class="launch-meter">
        <div class="launch-track" role="progressbar" aria-label="远征加载进度" :aria-valuenow="loading.percent">
          <i :style="{ width: loading.percent + '%' }" />
        </div>
        <span>{{ loading.label }}…</span>
        <strong>{{ loading.percent }}%</strong>
      </div>
    </div>
    <div v-else-if="view === 'home'" class="voyage-home">
      <MediaPreloadIndicator v-if="!hasLobby" persistent class="camp-preload" />
      <div :class="hasLobby ? 'camp-links' : 'toy-links'">
        <router-link v-if="hasLobby" to="/" class="camp-exit" aria-label="返回大厅"
          ><ArrowLeft /><span>返回大厅</span></router-link
        >
        <router-link v-if="hasLobby && !isStaticMode && !debug" to="/account?returnTo=expedition" class="camp-exit">
          {{ isAccount ? '我的账号' : '登录' }}
        </router-link>
        <CloudArchive
          v-if="!debug"
          :status="syncStatus"
          :disabled="busy"
          @manual="manual = $event"
          :content="content"
          :local="saved"
          :store="saves"
          @restored="saved = $event"
        />
      </div>
      <div class="camp-tools">
        <ArchiveButton :content="content" :profile="campaign.profile" :run="campaign.run" /><ArchiveButton
          statistics
          :attempts="campaign.attempts"
          :content="content"
          :profile="campaign.profile"
          :run="campaign.run"
        /><GameSettings />
      </div>
      <button v-if="showOpen" class="show-pass" :disabled="busy" @click="enterShow">
        <PartnerArt species="pet_zhikejji" />
        <span>斗鸡场<small>限时公演</small></span>
      </button>
      <h1>
        <img src="@/assets/expedition.webp" alt="阿卡迪亚远征" />
        <small class="camp-version">v{{ version }}</small>
      </h1>
      <div class="camp-menu">
        <ul v-if="slots.length" class="expedition-slots" aria-label="探索存档">
          <li v-for="{ run } in slots" :key="run.serial">
            <button class="resume" :disabled="busy" @click="resume(run.serial)">
              <span
                >远征 {{ run.serial + 1
                }}<small class="slot-time"
                  >{{ duration(run.statistics?.elapsed) }}
                  <template v-if="run.statistics?.updated"> · {{ date(run.statistics.updated) }}</template></small
                ></span
              >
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
        <SupportButton expedition />
      </div>
    </div>
    <ArenaExhibition
      v-else-if="view === 'exhibition' && showHistory"
      :environment="environment"
      :history="showHistory"
      :open="showOpen"
      @run="showRun = $event"
      @back="view = 'home'"
    />
    <DepartureHall
      v-else-if="view === 'party'"
      :profile="campaign.profile"
      :previous="lastDeparture(saved)"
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
      @reload="reload"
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
:global(.site-navigation:has(~ main > .voyage[data-hide-site-navigation])),
:global(.app-update:has(~ main > .voyage[data-hide-app-update])) {
  display: none;
}
.launch {
  position: relative;
  box-sizing: border-box;
  isolation: isolate;
  gap: 9cqh;
  background: radial-gradient(ellipse at 50% 85%, #389dc0, #10446b 43%, #06162f 90%);
}
.ridge {
  position: absolute;
  inset: auto 0 0;
  width: 100%;
  height: 42%;
  z-index: -1;
}
.launch img {
  width: min(82cqw, 86cqh, 560px);
  aspect-ratio: 3;
}
.launch-meter {
  width: min(75cqw, 76cqh, 456px);
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 12px;
  text-align: left;
  color: #fff;
  font-weight: 700;
  text-shadow: 0 2px 4px #03132b;
}
.launch-meter strong {
  color: var(--battle-gold);
  font-size: 1.35em;
  font-style: italic;
}
.launch-track {
  grid-column: 1 / -1;
  padding: 3px;
  border: 1px solid #a9e9ff;
  border-radius: 8px;
  background: #04152c;
  box-shadow: 0 4px 12px #02102880;
}
.launch-track i {
  display: block;
  position: relative;
  height: 8px;
  border-radius: 4px;
  background: linear-gradient(90deg, #168aff, var(--battle-cyan), #fff);
}
.launch-track i::after {
  content: '';
  position: absolute;
  right: -6px;
  top: -3px;
  width: 14px;
  height: 14px;
  transform: rotate(45deg);
  border: 2px solid white;
  box-sizing: border-box;
  background: var(--battle-gold);
}
@media (prefers-reduced-motion: no-preference) {
  .launch-track i {
    transition: width 200ms ease-out;
  }
}
.voyage-home,
.launch {
  --camp-top: 12px;
  --camp-side: 12px;
}
@supports (width: 1cqw) {
  .voyage-home,
  .launch {
    --camp-top: max(12px, 3cqh);
    --camp-side: max(12px, 3cqw);
  }
}
.camp-preload {
  position: absolute;
  top: var(--camp-top);
  left: calc(var(--camp-side) + 52px);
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
  top: var(--camp-top);
  left: var(--camp-side);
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
  top: var(--camp-top);
  right: var(--camp-side);
}
.voyage-home button.show-pass {
  position: absolute;
  top: var(--camp-top);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  padding: 3px 14px 3px 52px;
  border-radius: 24px 8px 8px 24px;
  border: 2px solid #ffdb85;
  background: linear-gradient(165deg, #b94823, #761e26);
  color: #fff4cf;
  box-shadow:
    0 3px 0 #5b2921,
    0 5px 10px #170d2555;
  font-size: 17px;
  line-height: 1.15;
  white-space: nowrap;
}
.show-pass .partner-art {
  position: absolute;
  left: -6px;
  width: 56px;
  height: 56px;
  transition: transform 0.2s;
}
.show-pass:hover .partner-art {
  transform: rotate(-10deg);
}
.show-pass small {
  display: block;
  font-size: 12px;
  color: #ffde8d;
}
@container (width < 760px) {
  .voyage-home:has(.show-pass) {
    padding-top: calc(var(--camp-top) + 112px);
  }
  .voyage-home button.show-pass {
    top: calc(var(--camp-top) + 53px);
  }
}
@container (width < 650px) {
  .camp-tools :deep(.camp-guide span) {
    display: none;
  }
}
.voyage-home :deep(.camp-guide) {
  padding-inline: 10px;
  background: #091c36cf;
}
.toy-links {
  display: contents;
}
.camp-links {
  position: absolute;
  top: var(--camp-top);
  left: var(--camp-side);
  display: flex;
  gap: 8px;
}
.camp-links .camp-exit,
.voyage-home .camp-links :deep(button.camp-cloud) {
  position: relative;
  inset: auto;
}
@container (width < 500px) {
  .camp-links .camp-exit span {
    display: none;
  }
}
@container (width < 370px) {
  .camp-links,
  .camp-tools {
    gap: 2px;
  }
  .camp-links .camp-exit {
    min-width: 44px;
    padding-inline: 4px;
    font-size: 14px;
  }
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
.camp-version {
  display: block;
  margin-right: 4%;
  text-align: right;
  font:
    600 14px/1.4 ui-monospace,
    monospace;
  color: #e1efff;
  text-shadow: 0 1px 3px #06182c;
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
.slot-time {
  display: block;
  font-size: 12px;
  font-weight: 400;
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
@supports not (container-type: size) {
  .voyage-home {
    gap: 20px;
  }
  .voyage-home h1 {
    width: min(88%, 65vh, 560px);
  }
  @media (max-width: 649px) {
    .camp-tools :deep(.camp-guide span),
    .camp-links .camp-exit span {
      display: none;
    }
    .camp-links,
    .camp-tools {
      gap: 2px;
    }
    .camp-links .camp-exit {
      min-width: 44px;
      padding-inline: 4px;
      font-size: 14px;
    }
  }
  @media (max-height: 529px) and (orientation: landscape) {
    .voyage-home {
      flex-direction: row;
      padding-block: 64px 12px;
    }
    .voyage-home h1 {
      width: 32%;
    }
    .camp-menu {
      margin-block: auto;
    }
  }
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

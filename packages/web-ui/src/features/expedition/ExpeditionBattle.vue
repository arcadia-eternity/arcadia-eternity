<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import './archive.css'
import ExpeditionTypeChart from './ExpeditionTypeChart.vue'
import { battleLogPlayerName } from '@/composition/useBattleLogFormatter'
import { skillDirectorKey } from '@/composition/skillAnimationWait'
import { useSound } from '@/composition/sound'
import bigDog from './arena-audio/big-dog.mp3'
import { catAct, courtyardAct, relayAct } from './guestActs'
import { traineeAct } from './traineeAct'
import { thunderAct } from './thunderAct'
import { swfPlayerKey } from '@/composition/swfPlayer'
import { createBundledSwfFactory } from '@/services/swf/direct'
import { movies } from 'virtual:expedition/manifest'
import resolveIcon from './guardian-marks/resolve.webp'
import pursuitIcon from './guardian-marks/pursuit.webp'
import schemeIcon from './guardian-marks/scheme.webp'
import { battleMarkPresentation, hiddenBattleMarks } from '@/components/battle/markVisibility'
import { clockKey } from './playClock'
import { inject, computed, provide, onBeforeUnmount, onMounted, nextTick, ref, shallowRef, watch } from 'vue'
import {
  arenaBoard,
  standardLength,
  encounterRules,
  journeyBattleInput,
  challengeTeam,
  bossStatus,
  expeditionBackground,
  internalPetMarks,
  guardianTraitInfo,
  capsuleChoices,
  captureActionId,
  inventory,
  captureWindow,
  commitCheckpoint,
  journey,
  observeBattle,
  restore,
  type Checkpoint,
  type Journey,
  type SaveStore,
  type Capsule,
} from '@arcadia-eternity/expedition'
import { createReusableTemplate } from '@vueuse/core'
import BattlePage from '@/pages/battlePage.vue'
import { deferAppUpdate } from '@/app/registerWorker'
import { useBattleStore } from '@/stores/battle'
import { BattleMessageType, type RegisteredActionSelection } from '@arcadia-eternity/const'
import ItemTray from './ItemTray.vue'
import CapsuleFlight from './CapsuleFlight.vue'
import CaptureBackdrop from './CaptureBackdrop.vue'
import { useCapsuleFlight } from './useCapsuleFlight'
import EggReveal, { type Reveal } from './EggReveal.vue'
import { hatchDetail } from './labels'
import CapsuleArt from './CapsuleArt.vue'
import BattleFeedback from './BattleFeedback.vue'
import ArenaSpectator from './ArenaSpectator.vue'
import ArenaCast from './ArenaCast.vue'
import CourtyardGrill from './CourtyardGrill.vue'
import BattleRecovery from './BattleRecovery.vue'
import EventSkillOverlay from './EventSkillOverlay.vue'
import StageObjective from './StageObjective.vue'
import RoadVignette from './RoadVignette.vue'
import { eventScene, battleSuccessScene } from './roadScene'
import CaptureDock from './CaptureDock.vue'
import type { ExpeditionEnvironment } from './environment'

// Mount once per encounter. A restored capture resumes the decision without replaying a win.
defineOptions({ inheritAttrs: false })
const traitIcons = {
  resolve: resolveIcon,
  pursuit: pursuitIcon,
  scheme: schemeIcon,
} satisfies Record<keyof typeof guardianTraitInfo, string>
const trialMarks = (Object.keys(guardianTraitInfo) as (keyof typeof guardianTraitInfo)[]).map(key => ({
  ...guardianTraitInfo[key],
  icon: traitIcons[key],
}))
provide(hiddenBattleMarks, new Set(internalPetMarks.filter(id => !trialMarks.some(mark => mark.id === id))))
const props = defineProps<{
  environment: ExpeditionEnvironment
  initial: Checkpoint | { campaign: Journey }
  saves?: SaveStore
  settledTarget?: string
}>()
const stamp = inject(clockKey, next => next)
const emit = defineEmits<{
  saved: [save: Checkpoint]
  exhibitionResult: [show: Journey]
  error: [error: unknown]
  reload: []
}>()
const [DefineOutcome, Outcome] = createReusableTemplate()
const { environment, saves } = props
const { content } = environment
if (environment.standard) provide(swfPlayerKey, createBundledSwfFactory(movies))
const save = shallowRef(saves ? restore(content, saves.owner, props.initial) : props.initial)
const store = useBattleStore()
function previouslyCaptured(species: string) {
  const family = content.forSpecies(species)
  return !!family && (save.value.campaign.profile.collection[family.id]?.captured ?? 0) > 0
}
const lifetime = new AbortController()
const monitored = shallowRef<Awaited<ReturnType<typeof environment.create>>>()
let disposed = false
const active = () => !disposed
const ready = ref(false)
const busy = ref(false)
const hatches = shallowRef<Reveal[]>([])
const farewell = ref<ReturnType<typeof battleSuccessScene>>()
const showInterlude = computed(() => {
  const phase = save.value.campaign.run?.phase.kind
  return !farewell.value && !hatches.value.length && phase !== 'battle' && phase !== 'capture' && phase !== 'recruit'
})
const failed = ref(false)
let observation: ReturnType<typeof observeBattle> | undefined

const departure = journey(save.value.campaign)
const arena = departure.run.arena ? arenaBoard(departure.run) : undefined
if (!saves && !arena?.exhibition) throw Error('Missing expedition save store')
// The local view follows red for playback. Both corners keep their own names in the log.
if (arena) provide(battleLogPlayerName, ref<string>())
if (arena?.id === 's1') provide(skillDirectorKey, thunderAct(arena.flipped))
const grillTaken = ref(false)
const fastPlayback = ref(false)
const skipping = ref(false)
if (arena?.id === 's14' || arena?.id === 's20') {
  const { playBundledEffect, stopEffects } = useSound()
  watch(skipping, skip => {
    if (skip) stopEffects()
  })
  provide(
    skillDirectorKey,
    arena.id === 's14'
      ? catAct(arena.flipped, playBundledEffect, arena.encore)
      : courtyardAct(arena.flipped, playBundledEffect, () => {
          grillTaken.value = true
        }),
  )
}
if (arena?.id === 's7') {
  const { playBundledEffect } = useSound()
  provide(skillDirectorKey, traineeAct(arena.flipped, playBundledEffect))
}
if (arena?.id === 's15') {
  const { playBundledEffect } = useSound()
  provide(skillDirectorKey, relayAct(arena.flipped, playBundledEffect))
  watch(
    () => {
      const id = (arena.flipped ? store.opponent : store.currentPlayer)?.activePet
      return id && store.getPetById(id)?.speciesID
    },
    species => {
      if (!skipping.value && species === 'pet_xiuxiu') playBundledEffect(bigDog, 0.85, fastPlayback.value ? 2 : 1)
    },
  )
}
const wager = arena?.ticket?.pick === 'prop' ? arena.propKey : undefined
const threshold = computed(() => {
  if (wager !== 'close') return
  const limit = (id?: string) => {
    const hp = id && store.getPetById(id)?.maxHp
    return hp ? 500 / hp + '%' : undefined
  }
  return {
    '--red-limit': limit(store.currentPlayer?.activePet),
    '--blue-limit': limit(store.opponent?.activePet),
  }
})

// Only advance the local presentation after the worker has emitted its final
// message. A terminal snapshot cancels queued animations and uses normal settlement.
watch(
  () => skipping.value && store.battleEndReceived,
  async skip => {
    const worker = monitored.value
    const player = store.currentPlayer
    if (!skip || !worker || !player || store.isBattleEnd) return
    try {
      const state = await worker.getState(player.id, false)
      if (active() && monitored.value === worker && store.battleInterface === worker && !store.isBattleEnd)
        store.installBattleSnapshot(state)
    } catch (error) {
      if (monitored.value === worker && !store.isBattleEnd) fail(error)
    }
  },
)
const rules = departure.run.phase.kind === 'battle' ? encounterRules(content, departure.run) : undefined
const encounter = departure.run.phase.kind === 'battle' ? departure.run.phase.encounter : undefined
let releaseBattleUpdate: (() => void) | undefined
const ally = encounter?.ally
const challenge = encounter && challengeTeam(departure.run) ? encounter.id : undefined
const friendlyDoubles = !!(ally || encounter?.lineup)
const friendlyName = encounter && (encounter.loaners || friendlyDoubles) ? encounter.id : undefined
const eventNotice = ref('')
let escortWipe: { revived?: string } | undefined
const lossNotice = ref<HTMLElement>()
// The next road stop can open a modal during this same render. Show the
// non-interactive notice above it after the stop has mounted.
watch(lossNotice, async notice => {
  await nextTick()
  if (notice?.isConnected) notice.showPopover?.()
})
function skipKnockout() {
  if (arena) {
    // Both teams can still be standing at the turn limit.
    const alive = store.battleState?.players.filter(player => player.team?.some(pet => pet.currentHp > 0))
    return skipping.value || !store.victor || alive?.length !== 1
  }
  // An ally can fall while our own active pet is still standing.
  if (ally && !encounter?.allyRole) return store.victor !== store.playerId
  return store.log.some(msg => msg.type === BattleMessageType.Info && msg.data.message === '捕捉成功')
}
const battleNumber = departure.run.wins + 1
// The result slot is inside the scaled battle camera. Mount the controls on the
// unscaled viewport of this encounter so touch targets survive portrait and fullscreen.
const screen = shallowRef<InstanceType<typeof BattlePage>>()
// The exhibition replaces this component with the desk. Wait for the same
// reveal as the normal result slot, even if settlement finishes before KO.
const exhibitionResult = shallowRef<Journey>()
if (!saves) {
  watch(
    () => screen.value?.showBattleEndUI && exhibitionResult.value,
    result => {
      if (result) emit('exhibitionResult', result)
    },
  )
}
const backdrop = shallowRef<InstanceType<typeof CaptureBackdrop>>()
const camera = computed(() => (screen.value ?? backdrop.value)?.$el.querySelector('.battle-shell'))
const flightTarget = computed(() => camera.value?.querySelector('.battle-scene') ?? camera.value)
const { flight, arm, play, done } = useCapsuleFlight()
const chart = ref<HTMLDialogElement>()
const chartOpen = ref(false)
function openChart() {
  chartOpen.value = true
  chart.value?.showModal()
}
const opponentPet = computed(() => store.opponent && store.getPetById(store.opponent.activePet))
const boss = computed(() => {
  if (!ready.value || !store.opponent || !store.battleState || !opponentPet.value) return undefined
  return bossStatus(
    departure.run,
    opponentPet.value,
    store.battleState.currentTurn,
    store.currentPlayer ? store.getPetById(store.currentPlayer.activePet) : undefined,
  )
})
provide(battleMarkPresentation, id => {
  const mark = trialMarks.find(m => m.id === id)
  if (!mark) return
  const state = boss.value?.trait
  const active = !mark.half || (state?.id === id && state.active)
  const condition = mark.half
    ? (active ? '已生效。' : '尚未生效。') + '体力首次降至 50% 或以下后，' + mark.effect + '。回血后仍然有效。'
    : mark.effect + '。'
  return { name: mark.name, icon: mark.icon, description: condition, active }
})
const bossSegments = computed(() => {
  const { phase } = departure.run
  if (boss.value?.segments) return boss.value.segments
  return boss.value?.total ?? (phase.kind === 'battle' && phase.encounter.kind === 'leader' ? 1 : undefined)
})
const sceneBackground = expeditionBackground(departure.run)
const stock = computed(() => store.currentPlayer && inventory(store.currentPlayer))
const tabs = computed(() => {
  if (!stock.value?.present || !capsuleChoices.some(i => stock.value?.count(i.key))) return []
  // A doubles throw takes both actions. Only the first decision may offer it,
  // and only after the other wild opponent has fallen.
  const doubles = !!store.opponent?.activePets
  const disabled =
    failed.value || !store.availableActions.some(a => a.type === 'action' && a.action === captureActionId)
  if (doubles && disabled) return []
  const actionLabel = doubles && opponentPet.value ? '全队投掷 · ' + opponentPet.value.name : undefined
  return [{ id: 'capture', label: '捕捉', icon: 'capsule', actionLabel, disabled }] as const
})
function offer(actions: RegisteredActionSelection[], key: Capsule) {
  return actions.find(a => a.action === captureActionId && a.option === key)
}
function items(actions: RegisteredActionSelection[]) {
  return capsuleChoices
    .map(({ key, name, detail }) => ({
      key,
      name,
      detail,
      quantity: stock.value?.count(key) ?? 0,
      enabled: !failed.value && !!offer(actions, key),
    }))
    .filter(i => i.quantity > 0)
}
function submitThrow(
  key: Capsule,
  actions: RegisteredActionSelection[],
  submit: (a: RegisteredActionSelection) => void,
  close: () => void,
) {
  const action = offer(actions, key)
  if (action && !failed.value) {
    arm(key)
    submit(action)
    close()
  }
}
function fail(error: unknown) {
  if (!active()) return
  monitored.value = undefined
  failed.value = true
  emit('error', error)
}
function reload() {
  if (!active() || !monitored.value || (ready.value && store.battleInterface !== monitored.value)) return
  disposed = true
  monitored.value = undefined
  lifetime.abort()
  emit('reload')
}

async function transition(change: (current: Journey) => Journey | Promise<Journey>, capsule?: Capsule) {
  if (busy.value || failed.value || !active()) return
  busy.value = true
  // Capture and recruitment decisions after settlement get their own short hold.
  const releaseUpdate = releaseBattleUpdate ?? deferAppUpdate()
  try {
    const previous = save.value
    const updated = await change(journey(previous.campaign))
    if (!active()) return
    // Once a write starts only its completion can release the hold, even on unmount.
    releaseBattleUpdate = undefined
    // The worker's final state is in hand. Never offer to restart during or after the write.
    monitored.value = undefined
    // An exhibition has no checkpoint, play clock or access to the player's slots.
    if (!saves) {
      exhibitionResult.value = updated
      return
    }
    if (!('sequence' in previous)) throw Error('Missing expedition checkpoint')
    const committed = await commitCheckpoint(saves, content, previous, stamp(updated))
    if (!active()) return
    // Commit first. Reload during a throw must not reroll it, even on the last capsule.
    if (capsule) await play(capsule, updated.run.phase.kind === 'recruit')
    if (!active()) return
    if (!arena && previous.campaign.run?.phase.kind === 'battle') {
      farewell.value = battleSuccessScene(departure.run, updated.run)
      const unlocked = updated.profile.unlockedFusions?.find(
        key => !previous.campaign.profile.unlockedFusions?.includes(key),
      )
      if (unlocked) {
        eventNotice.value = content.fusions.get(unlocked)?.unlockNotice ?? ''
      } else if (rules?.defeatNotice && updated.run.visit?.choice === 'lost') {
        eventNotice.value = rules.defeatNotice
      } else if (challenge && updated.run.visit?.choice === 'lost') {
        eventNotice.value = challenge + '挑战未通过'
      } else if (friendlyDoubles && updated.run.visit?.choice === 'lost') {
        const escort = ally && !encounter?.allyRole
        const fell = escort && store.log.some(m => m.type === BattleMessageType.PetDefeated && m.data.pet === ally.id)
        if (escortWipe) {
          eventNotice.value =
            (escort ? '己方全倒，护送失败' : '出战精灵全倒，挑战未通过') +
            (escortWipe.revived ? ' · ' + escortWipe.revived + '以 1 HP 复活' : '')
        } else eventNotice.value = fell && ally ? ally.name + '倒下了，护送失败' : '已退出「' + friendlyName + '」'
      }
      hatches.value = (updated.run.report?.hatched ?? []).map(hatch => {
        const species = content.family(hatch.family).starter
        return {
          species,
          label: content.world?.name(species) ?? species,
          detail: hatchDetail(content, hatch),
        }
      })
    }
    save.value = committed
    emit('saved', committed)
  } catch (error) {
    fail(error)
  } finally {
    busy.value = false
    releaseBattleUpdate = undefined
    releaseUpdate()
  }
}

onMounted(async () => {
  const { run } = departure
  if (run.phase.kind !== 'battle') return
  releaseBattleUpdate = deferAppUpdate()
  let host: Awaited<ReturnType<typeof environment.create>> | undefined
  try {
    host = await environment.create(journeyBattleInput(content, departure), lifetime.signal, !!arena)
    const worker = host
    lifetime.signal.throwIfAborted()
    monitored.value = worker
    worker.onClosed(() => {
      const fault = worker.status().fault
      if (fault && ready.value && monitored.value === worker) fail(fault)
    })
    observation = observeBattle(content, run, host)
    const player = (await host.getState(undefined, true)).players[0].id
    lifetime.signal.throwIfAborted()
    await store.initBattle(host, player, 'local', active)
    lifetime.signal.throwIfAborted()
    if (store.battleInterface !== host) throw Error('Battle session superseded')
    ready.value = true
  } catch (error) {
    observation?.dispose()
    if (host && store.battleInterface === host) await store.resetBattleWithoutSurrender()
    else await host?.cleanup()
    fail(error)
  }
})

watch(
  () => ready.value && store.isBattleEnd,
  ended => {
    const result = observation
    if (!ended || !result || !active()) return
    void transition(async current => {
      const settled = await result.settle(current)
      if ('escortWipe' in settled) escortWipe = settled.escortWipe
      return settled.campaign
    }).finally(() => {
      if (observation === result) {
        observation = undefined
        result.dispose()
      }
    })
  },
)

function decide(apply: (window: ReturnType<typeof captureWindow>) => void, capsule?: Capsule) {
  void transition(current => {
    const window = captureWindow(content, current)
    apply(window)
    return window.actions.checkpoint.state
  }, capsule)
}
function throwCapsule(key: Capsule) {
  decide(w => w.actions.execute(w.throwBall(key)), key)
}
function pass() {
  decide(w => w.actions.execute(w.pass()))
}
function recruit(choice: string) {
  decide(w => w.actions.execute(w.recruit(choice)))
}

onBeforeUnmount(() => {
  disposed = true
  releaseBattleUpdate?.()
  // After handoff BattlePage owns normal cleanup. Aborting a live Worker would mark it faulted.
  if (!ready.value) lifetime.abort()
  observation?.dispose()
  observation = undefined
})
</script>
<template>
  <DefineOutcome>
    <EggReveal v-if="hatches.length" hatching :results="hatches" @done="hatches = []" />
    <RoadVignette
      v-else-if="farewell"
      class="guide-farewell"
      :scene="
        eventScene(
          farewell.id,
          save.campaign.run?.phase.kind === 'recruit' ? save.campaign.run.phase.target.species : undefined,
          farewell.title,
          departure.run.path?.at(-1),
          'success',
        )
      "
      :title="farewell.title"
      :text="farewell.text"
      fullscreen
      interactive
    >
      <button class="battle-control seer-glass-surface" @click="farewell = undefined">继续</button>
    </RoadVignette>
    <CaptureDock
      v-else-if="save.campaign.run && ['capture', 'recruit'].includes(save.campaign.run.phase.kind)"
      :busy="busy"
      :run="save.campaign.run"
      :content="content"
      @throw="throwCapsule"
      @pass="pass"
      @recruit="recruit"
    />
    <Teleport v-else-if="showInterlude" :to="settledTarget ?? screen?.$el" :disabled="!settledTarget && !screen">
      <slot name="settled" :checkpoint="save" />
      <aside
        v-if="eventNotice"
        ref="lossNotice"
        popover="manual"
        role="status"
        class="ally-loss"
        @animationend="eventNotice = ''"
      >
        {{ eventNotice }} · 远征继续
      </aside>
    </Teleport>
  </DefineOutcome>
  <BattlePage
    :boss-segments="bossSegments"
    :allied-pet="ally?.id"
    ref="screen"
    v-if="ready && !failed"
    v-bind="$attrs"
    :inert="!!settledTarget && showInterlude"
    :command-tabs="tabs"
    :skip-knockout="skipKnockout"
    :spectator-mode="!!arena"
    :fast-playback="fastPlayback"
    :class="{ 'arena-close': wager === 'close', 'arena-courtyard': arena?.id === 's20' }"
    :style="threshold"
    :scene-background="sceneBackground"
    hide-skins
    skip-loading-screen
  >
    <template #skill-overlay="{ caster, skill, movie }">
      <ArenaCast v-if="arena" :match="arena.id" :skill="skill" :blue="caster === store.opponent?.activePet" />
      <EventSkillOverlay v-else :overlay="rules?.overlay" :caster="caster" :skill="skill" :movie="movie" />
    </template>
    <template v-if="arena" #spectator>
      <ArenaSpectator :board="arena" v-model:fast="fastPlayback" :skipping="skipping" @skip="skipping = true" />
    </template>
    <template v-if="arena" #player-badge>
      <span class="corner red">红</span>
    </template>
    <template #opponent-badge="{ pet }">
      <span v-if="arena" class="corner blue">蓝</span>
      <span
        v-else-if="previouslyCaptured(pet.originalSpeciesID ?? pet.speciesID)"
        class="capture-badge"
        title="已捕捉"
        role="img"
        aria-label="已捕捉"
      >
        <CapsuleArt item="regular" />
      </span>
    </template>
    <template #progress>
      <div v-if="arena" class="expedition-progress">
        <span>第 {{ arena.round }} 场</span>
        <span v-if="arena.id === 's20'">限 4 回合</span>
        <span v-else-if="wager === 'quick'">限 5 回合</span>
        <span v-else-if="wager === 'fifth'">看第 5 回合</span>
        <span v-else>限 8 回合</span>
      </div>
      <div v-else class="expedition-progress">
        <span v-if="friendlyName">{{ friendlyName }}</span>
        <span v-else
          >第 {{ battleNumber }} 战 <small>/ {{ standardLength }}</small></span
        >
        <small v-if="departure.run.story === 'stargazer' && battleNumber === 60 && boss?.field">{{ boss.field }}</small>
        <progress v-else-if="!friendlyName" aria-label="远征战次" :value="battleNumber" :max="standardLength" />
        <button class="chart-open" aria-label="属性克制表" aria-haspopup="dialog" @click="openChart">克制表</button>
        <Teleport to="body">
          <dialog ref="chart" class="battle-theme field-book" aria-label="属性克制表" @close="chartOpen = false">
            <header>
              <SeerButton variant="glass" @click="chart?.close()">返回战斗</SeerButton>
              <h1>属性克制表</h1>
            </header>
            <ExpeditionTypeChart v-if="chartOpen" :initial="opponentPet?.element" />
          </dialog>
        </Teleport>
      </div>
    </template>
    <template #commands="{ tab, actions, submit, close, portrait }">
      <ItemTray
        :key="tab"
        :portrait="portrait"
        :items="items(actions)"
        @use="submitThrow($event, actions, submit, close)"
      />
    </template>
    <template #result><Outcome /></template>
  </BattlePage>
  <div v-else-if="failed" role="alert">远征中断，请重新读取存档</div>
  <CaptureBackdrop
    v-else-if="save.campaign.run && ['capture', 'recruit'].includes(save.campaign.run.phase.kind)"
    ref="backdrop"
    :scene="sceneBackground"
    :run="save.campaign.run"
    v-bind="$attrs"
    ><Outcome
  /></CaptureBackdrop>
  <div v-else-if="save.campaign.run?.phase.kind !== 'battle'" class="battle-theme" v-bind="$attrs"><Outcome /></div>
  <Teleport v-if="monitored" :to="screen?.$el ?? 'body'" :disabled="!screen">
    <BattleRecovery :worker="monitored" @reload="reload" />
  </Teleport>
  <Teleport v-if="ready && !store.isBattleEnd && camera" :to="camera">
    <BattleFeedback :marks="content.index.marks" />
    <StageObjective v-if="!arena" :run="departure.run" />
  </Teleport>
  <Teleport v-if="arena?.id === 's20' && ready && flightTarget && !showInterlude && !skipping" :to="flightTarget">
    <CourtyardGrill :taken="grillTaken" :fast="fastPlayback" />
  </Teleport>
  <Teleport v-if="flight && flightTarget" :to="flightTarget">
    <CapsuleFlight v-bind="flight" @done="done" />
  </Teleport>
</template>
<style scoped>
.corner {
  position: absolute;
  bottom: 0;
  padding: 2px 6px;
  border: 1px solid #ffedbc;
  border-radius: 6px;
  color: white;
  font-size: 15px;
  font-weight: bold;
}
.corner.red {
  left: 0;
  background: #ae292c;
}
.corner.blue {
  right: 0;
  background: #096ca9;
}
.arena-courtyard :deep(.battle-skill-callout) {
  display: none;
}
.arena-close :deep(.battle-bars__row--hp .battle-bars__track)::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 var(--red-limit);
  width: 3px;
  background: #fff3ad;
  box-shadow: 0 0 3px #271307;
}
.arena-close :deep(.battle-bars--reverse .battle-bars__row--hp .battle-bars__track)::after {
  left: auto;
  right: var(--blue-limit);
}
.ally-loss {
  position: fixed;
  inset: max(14px, env(safe-area-inset-top)) 0 auto;
  margin: 0 auto;
  box-sizing: border-box;
  width: max-content;
  max-width: 95vw;
  z-index: 9999;
  font-size: clamp(14px, 1.4vw, 20px);
  color: var(--battle-gold);
  font-weight: 700;
  text-align: center;
  background: #07192ef5;
  padding: 0.6em 1.1em;
  border: 1px solid #77acbf;
  border-radius: 12px;
  pointer-events: none;
  animation: fade-loss 3.5s both;
}
@keyframes fade-loss {
  90% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
.guide-farewell {
  font-size: 26px;
}
.guide-farewell button {
  margin-top: 0.6em;
  padding: 0.4em 1.5em;
  font-size: inherit;
}
.battle-portrait .guide-farewell {
  font-size: 16px;
}
.capture-badge {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #102337;
  box-shadow: 0 0 0 1px #89efff;
}
.capture-badge .capsule-art {
  width: 100%;
  height: 100%;
}

.expedition-progress {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #ffda8e;
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.battle-portrait .expedition-progress progress {
  display: none;
}
.battle-portrait .expedition-progress {
  grid-column: 1 / -1;
  flex-wrap: wrap;
  gap: 2px;
  font-size: 11px;
  text-align: center;
}
.battle-portrait.battle-doubles .expedition-progress {
  font-size: 12px;
  gap: 7px;
  flex-wrap: nowrap;
  white-space: nowrap;
}
.chart-open {
  pointer-events: auto;
  cursor: pointer;
  border: 1px solid #648ba5;
  border-radius: 6px;
  color: #daefff;
  padding: 2px 6px;
  background: #12324b;
}
.expedition-progress small {
  color: #d2dce5;
}
.expedition-progress progress {
  appearance: none;
  width: 60px;
  height: 5px;
  overflow: hidden;
  border: 0;
  border-radius: 4px;
  background: #405263;
}
.expedition-progress progress::-webkit-progress-bar {
  background: transparent;
}
.expedition-progress progress::-webkit-progress-value {
  background: #ffcf71;
}
.expedition-progress progress::-moz-progress-bar {
  background: #ffcf71;
}
</style>

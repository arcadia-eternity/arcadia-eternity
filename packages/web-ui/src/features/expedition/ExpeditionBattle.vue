<script setup lang="ts">
import { swfPlayerKey } from '@/composition/swfPlayer'
import { createBundledSwfFactory } from '@/services/swf/direct'
import { movies } from 'virtual:expedition/manifest'
import { hiddenBattleMarks } from '@/components/battle/markVisibility'
import { computed, provide, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  journeyBattleInput,
  bossStatus,
  expeditionBackground,
  internalPetMarks,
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
import { useBattleViewStore } from '@/stores/battleView'
import BattlePage from '@/pages/battlePage.vue'
import { useBattleStore } from '@/stores/battle'
import type { RegisteredActionSelection } from '@arcadia-eternity/const'
import { useTurnCheckpoints } from './useTurnCheckpoints'
import ItemTray from './ItemTray.vue'
import CaptureDock from './CaptureDock.vue'
import type { ExpeditionEnvironment } from './environment'

// Mount once per encounter. A restored capture resumes the decision without replaying a win.
defineOptions({ inheritAttrs: false })
provide(hiddenBattleMarks, new Set(internalPetMarks))
const props = defineProps<{ environment: ExpeditionEnvironment; initial: Checkpoint; saves: SaveStore }>()
const emit = defineEmits<{ saved: [save: Checkpoint]; error: [error: unknown] }>()
const [DefineOutcome, Outcome] = createReusableTemplate()
const { environment, saves } = props
const { content } = environment
if (environment.standard) provide(swfPlayerKey, createBundledSwfFactory(movies))
const save = shallowRef(restore(content, saves.owner, props.initial))
const store = useBattleStore()
const lifetime = new AbortController()
let disposed = false
const active = () => !disposed
const ready = ref(false)
const busy = ref(false)
const failed = ref(false)
let observation: ReturnType<typeof observeBattle> | undefined

const departure = journey(save.value.campaign)
// The result slot is inside the scaled battle camera. Mount the controls on the
// unscaled viewport of this encounter so touch targets survive portrait and fullscreen.
const screen = shallowRef<InstanceType<typeof BattlePage>>()
const view = useBattleViewStore()
const boss = computed(() => {
  if (!ready.value || store.isBattleEnd || view.showLogDetail || !store.opponent || !store.battleState) return undefined
  const pet = store.getPetById(store.opponent.activePet)
  if (pet && pet.currentHp > 0)
    return bossStatus(departure.run, pet, store.battleState.currentTurn, store.opponent.rage)
  return undefined
})
const sceneBackground = expeditionBackground(departure.run)
const stock = computed(() => store.currentPlayer && inventory(store.currentPlayer))
const tabs = computed(() =>
  stock.value?.present && capsuleChoices.some(i => stock.value?.count(i.key))
    ? ([{ id: 'capture', label: '捕捉', icon: 'capsule' }] as const)
    : [],
)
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
    submit(action)
    close()
  }
}
function fail(error: unknown) {
  if (!active()) return
  failed.value = true
  emit('error', error)
}

const { finishTurns, pending } = useTurnCheckpoints(
  content,
  saves,
  save,
  value => {
    if (active()) emit('saved', value)
  },
  fail,
  () => {
    const current = journey(save.value.campaign)
    const phase = current.run.phase
    if (phase.kind !== 'battle' || !observation) throw Error('远征战斗已结束')
    return { ...current, run: { ...current.run, phase: { ...phase, evidence: observation.checkpoint() } } }
  },
)

async function transition(change: (current: Journey) => Journey | Promise<Journey>) {
  if (busy.value || failed.value || !active()) return
  busy.value = true
  try {
    if (!(await finishTurns()) || !active()) return
    const previous = save.value
    const updated = await change(journey(previous.campaign))
    if (!active()) return
    const committed = await commitCheckpoint(saves, content, previous, updated)
    if (!active()) return
    save.value = committed
    emit('saved', committed)
  } catch (error) {
    fail(error)
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  const { run } = departure
  if (run.phase.kind !== 'battle') return
  let host: Awaited<ReturnType<typeof environment.create>> | undefined
  try {
    host = await environment.create(journeyBattleInput(content, departure), lifetime.signal)
    const worker = host
    worker.onClosed(() => {
      const fault = worker.status().fault
      if (fault && ready.value) fail(fault)
    })
    lifetime.signal.throwIfAborted()
    observation = observeBattle(content, run, host)
    if (save.value.battle) await host.restoreRuntimeSnapshot(save.value.battle)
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
    void transition(async current => (await result.settle(current)).campaign).finally(() => {
      if (observation === result) {
        observation = undefined
        result.dispose()
      }
    })
  },
)

function decide(apply: (window: ReturnType<typeof captureWindow>) => void) {
  void transition(current => {
    const window = captureWindow(content, current)
    apply(window)
    return window.actions.checkpoint.state
  })
}
function throwCapsule(key: Capsule) {
  decide(w => w.actions.execute(w.throwBall(key)))
}
function pass() {
  decide(w => w.actions.execute(w.pass()))
}
function recruit(choice: string) {
  decide(w => w.actions.execute(w.recruit(choice)))
}

onBeforeUnmount(() => {
  disposed = true
  // After handoff BattlePage owns normal cleanup. Aborting a live Worker would mark it faulted.
  if (!ready.value) lifetime.abort()
  observation?.dispose()
  observation = undefined
})
</script>
<template>
  <DefineOutcome>
    <CaptureDock
      v-if="save.campaign.run && ['capture', 'recruit'].includes(save.campaign.run.phase.kind)"
      :busy="busy"
      :run="save.campaign.run"
      @throw="throwCapsule"
      @pass="pass"
      @recruit="recruit"
    />
    <Teleport v-else-if="save.campaign.run?.phase.kind !== 'battle'" :to="screen?.$el" :disabled="!screen">
      <slot name="settled" :checkpoint="save" />
    </Teleport>
  </DefineOutcome>
  <BattlePage
    ref="screen"
    v-if="ready && !failed"
    v-bind="$attrs"
    :command-tabs="tabs"
    :commands-pending="pending"
    :scene-background="sceneBackground"
  >
    <template #commands="{ tab, actions, submit, close }">
      <ItemTray :key="tab" :items="items(actions)" @use="submitThrow($event, actions, submit, close)" />
    </template>
    <template #result><Outcome /></template>
  </BattlePage>
  <div v-else-if="failed" role="alert">远征中断，请重新读取存档</div>
  <div v-else-if="save.campaign.run?.phase.kind !== 'battle'" class="battle-theme" v-bind="$attrs"><Outcome /></div>

  <Teleport v-if="boss && screen" :to="screen.$el">
    <aside class="boss-signal" role="status" :style="{ '--stage-height': view.scale * view.BATTLE_VIEW_HEIGHT + 'px' }">
      <b>阶段 {{ boss.phase }} / {{ boss.total }} · {{ boss.title }}</b>
      <span v-if="boss.intent">{{ boss.intent }}</span>
    </aside>
  </Teleport>
</template>
<style scoped>
.boss-signal {
  position: absolute;
  left: 50%;
  top: calc(50% - var(--stage-height) * 0.32);
  transform: translateX(-50%);
  max-width: 52%;
  width: fit-content;
  pointer-events: none;
  text-align: center;
  background: #07182eef;
  color: var(--battle-text);
  border: 1px solid #e9b759;
  border-radius: 9px;
  padding: 5px 13px;
  font-size: clamp(13px, 1.24cqw, 20px);
  line-height: 1.35;
}
.boss-signal b {
  display: block;
  color: var(--battle-gold);
}
:global(.battle-viewport:has(.battle-loading) .boss-signal) {
  display: none;
}
@container (orientation:portrait) {
  .boss-signal {
    top: auto;
    bottom: calc(50% + var(--stage-height) * 0.5 + 8px);
    max-width: 90%;
    width: max-content;
  }
}
@container (height < 450px) and (orientation:landscape) {
  .boss-signal {
    line-height: 1.2;
    padding: 3px 7px;
  }
}
</style>

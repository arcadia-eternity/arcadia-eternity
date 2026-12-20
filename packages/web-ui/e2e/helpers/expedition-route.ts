import { defineComponent, h, onUnmounted, shallowRef } from 'vue'
import { WorkerBattleSystem } from '@arcadia-eternity/battle/sandbox'
import router from '@/router'
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  collect,
  addCapsules,
  commitCheckpoint,
  createMember,
  depart,
  enterBattle,
  journey,
  marketWindow,
  newProfile,
  restore,
  type Checkpoint,
  type Journey,
} from '@arcadia-eternity/expedition'
import { lampLocalStore } from '@arcadia-eternity/expedition/browser'
import ExpeditionBattle from '@/features/expedition/ExpeditionBattle.vue'
import { openExpeditionEnvironment } from '@/features/expedition/environment'
import { useBattleStore } from '@/stores/battle'

export async function start(pack: { groups: unknown; config: unknown; missFirst: boolean }) {
  const lease = new AbortController()
  const environment = await openExpeditionEnvironment(pack, lease.signal)
  const { content } = environment
  const saves = lampLocalStore('browser-expedition')
  const start = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida', 'skill_shuipao'] }
  const profile = collect(content, newProfile('collection'), { ...start, ivs: individualValueSpread(24) }, 'starter')
  function encounter(c: Journey) {
    const enemy = createMember(content, 'wild-' + c.run.wins, {
      name: '休休',
      species: 'pet_xiuxiu',
      level: 5,
      nature: 'Hardy',
      skills: ['skill_lizhua'],
      ivs: individualValueSpread(15),
    })
    return enterBattle(c, {
      kind: 'wild',
      id: '草原',
      enemies: [enemy],
      capture: { baseChance: pack.missFirst ? 0.00001 : 1 },
    })
  }
  const initial = depart(content, { attempts: 0, profile, run: null }, 'first', [start], {
    budget: 10,
    level: 20,
    stories: ['joseph', 'satan'],
  })
  const existing = await saves.read()
  const save = shallowRef(
    existing
      ? restore(content, saves.owner, existing)
      : await commitCheckpoint(
          saves,
          content,
          null,
          encounter(pack.missFirst ? addCapsules(initial, 'master') : initial),
        ),
  )
  // Hold the first real checkpoint write to expose the command/save race even on fast storage.
  let unblock: (() => void) | undefined
  if (pack.missFirst && !existing) {
    const persist = saves.compareAndSet.bind(saves)
    saves.compareAndSet = async (sequence, next) => {
      if (next.battle && sequence === 0)
        await new Promise<void>(resolve => {
          unblock = resolve
        })
      return persist(sequence, next)
    }
  }
  const first = shallowRef<ReturnType<typeof useBattleStore>['battleInterface']>()
  const store = useBattleStore()
  async function next(cp: Checkpoint) {
    first.value = store.battleInterface
    const market = marketWindow(content, journey(cp.campaign))
    market.actions.execute(market.pass())
    save.value = await commitCheckpoint(saves, content, cp, encounter(market.actions.checkpoint.state))
  }
  router.addRoute({
    path: '/test-expedition',
    name: 'ExpeditionTest',
    component: defineComponent({
      setup() {
        onUnmounted(() => {
          void environment.close().finally(() => lease.abort())
        })
        return () =>
          h(
            ExpeditionBattle,
            {
              key: save.value.sequence,
              environment,
              initial: save.value,
              saves,
              onError: (e: unknown) => {
                throw e
              },
            },
            {
              settled: ({ checkpoint }: { checkpoint: Checkpoint }) =>
                h('button', { class: 'battle-control', onClick: () => next(checkpoint) }, '下一场'),
            },
          )
      },
    }),
  })
  await router.push('/test-expedition')
  return async (inspect?: string) => {
    if (inspect === 'saving') return !!unblock && !store.hasPendingBattleMessages && store.availableActions.length > 0
    if (inspect === 'persist') {
      if (!unblock) throw Error('Expected pending checkpoint')
      unblock()
      unblock = undefined
      return true
    }
    if (inspect === 'turn') {
      const cp = restore(content, saves.owner, await saves.read())
      const player = store.currentPlayer
      return {
        sequence: cp.sequence,
        snapshot: !!cp.battle,
        turn: store.battleState?.currentTurn,
        hp: player?.team?.[0]?.currentHp,
        rage: player?.currentRage,
      }
    }
    if (inspect === 'sessions') return environment.status().map(s => [s.state, s.cleanup])
    const { campaign, sequence } = restore(content, saves.owner, await saves.read())
    const { run } = journey(campaign)
    const old = first.value,
      current = store.battleInterface
    const released =
      old instanceof WorkerBattleSystem && old.status().cleanup === 'graceful' && old.status().state === 'disposed'
    const reused =
      old instanceof WorkerBattleSystem &&
      current instanceof WorkerBattleSystem &&
      old.status().workerId !== undefined &&
      old.status().workerId === current.status().workerId
    return {
      released,
      reused,
      sequence,
      wins: run.wins,
      phase: run.phase.kind,
      stock: run.capsules.regular,
      team: run.team.map(m => m.species),
      caught: campaign.profile.collection.xiuxiu?.captured,
      newHost: !!first.value && !!store.battleInterface && first.value !== store.battleInterface,
    }
  }
}

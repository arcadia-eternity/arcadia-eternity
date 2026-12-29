import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { individualValueSpread, BattleStatus } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import {
  marketWindow,
  captureWindow,
  captureActionId,
  addCapsules,
  checkpointFor,
  collect,
  newProfile,
  launch,
  observeBattle,
  journey,
  roadWindow,
  restore,
  journeyBattleInput,
  expeditionExtension as ext,
  prepareExpedition,
  type WorldDefinition,
  type Journey,
} from '../src'
import { due, openSlots } from '../src/world/contracts'
import { guestStories } from '../src/standard/guestStories'
import { schedule } from '../src/world/schedule'
import type { RoadEvent, Stage } from '../src/world/events'
import { auditCampaign, config, groups, data, index } from './base'

const area = ['grass', 'water', 'fire', 'ice', 'wind', 'bug']
const site = (species: string) => ({ species, location: species })
const world: WorldDefinition = {
  revision: 'commission',
  origins: ['grass'],
  regions: area.map((id, i) => ({
    id,
    name: id,
    exits: i < 4 ? [area[(i + 1) % 4]] : undefined,
    common: [site('pet_qilu')],
    uncommon: [site('pet_lanmiao')],
    trial: site('pet_maoguai'),
    leaders: [site('pet_buer')],
  })),
  invitations: [],
  growth: [],
  budget: 10,
  startLevel: 8,
  stories: [
    {
      id: 'satan',
      title: '七宗炼狱',
      hint: '裂隙',
      warning: '冥变',
      rare: [site('pet_qilu'), site('pet_lanmiao')],
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '回廊',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
  chapters: area.map(() => ({ first: 10, last: 16, trainers: [6], challenge: 20 })),
  ending: [92, 94, 97, 100],
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
}
const owner = { platform: 'lamp', account: 'contract' } as const
const catalog = createContentCatalog(ext.extend(data), ext.revision, ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  actions: ext.actions,
}))
function sample(condition: 'protect' | 'retreat' | 'limit' | 'wild', delay = 0, wager = false) {
  const event: RoadEvent = {
    id: 'rescue',
    recruitOnMiss: wager ? guestStories.recruitOnMiss : undefined,
    once: 'outpost',
    contracts: true,
    reward: (c, i) => ({ ...c, run: { ...c.run, coins: c.run.coins + (i + 1) * 17 } }),
    offer({ current, openSlots: slots, camp }) {
      if (camp || slots[0] !== current.run.wins || slots.length < 2) return
      const first: Stage = {
        title: '救援',
        recruit: condition === 'limit' || condition === 'protect' ? 'pet_maoguai' : undefined,
        detail: '守住',
        location: '据点',
        roster: ['pet_xiuxiu'],
        moves: ['skill_lizhua'],
        at: slots[0],
        objective:
          condition === 'wild'
            ? undefined
            : condition === 'protect'
              ? { kind: 'protect', member: current.run.lead }
              : { kind: condition, turns: condition === 'limit' ? 2 : 1 },
      }
      if (condition === 'wild')
        Object.assign(first, { wild: true, recruit: 'pet_xiuxiu', recruitMoves: ['skill_lizhua', 'skill_zhuangji'] })
      const pursuit = slots.find(at => at > slots[0] + delay)
      if (pursuit === undefined) return
      const next: Stage = {
        title: '追击',
        detail: '可选',
        location: '港口',
        roster: ['pet_xiuxiu'],
        at: pursuit,
        optional: true,
        recruit: 'pet_maoguai',
      }
      return {
        title: '据点',
        text: '追击',
        options: [
          { key: wager ? 'wager' : 'start', label: '救援', apply: c => c, contract: { stages: [first, next] } },
        ],
      }
    },
  }
  const rules = {
    ...config,
    families: config.families.map(f =>
      f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
    ),
  }
  const content = prepareExpedition(
    { world, config: rules, groups, events: [event] },
    data,
    index.revision,
    index.effectIds,
  )
  const starters = [
    { family: 'dilan', name: '迪兰', skills: ['skill_paida'], nature: 'Hardy' },
    { family: 'xiuxiu', name: '休休', skills: ['skill_lizhua'], nature: 'Hardy' },
  ]
  const profile = starters.reduce(
    (p, s) => collect(content, p, { ...s, ivs: individualValueSpread(24) }, 'starter'),
    newProfile('commissions'),
  )
  for (let seed = 0; seed < 32; seed++) {
    const c = launch(content, { profile, attempts: 0, run: null }, 'contract-' + seed, starters)
    c.run.path = ['grass']
    c.run.team[0].level = 80
    c.run.team[0].skills.push('skill_sashui')
    if (condition === 'protect') {
      c.run.team[1].level = 80
      c.run.team[0].level = 1
      c.run.team[0].hp = 0.001
    }
    // The immediate and delayed fixtures both need contiguous wild stops before trainer six.
    for (let wins = 2; wins <= 3 - delay; wins++) {
      c.run.wins = wins
      const road = roadWindow(content, c)
      if (!road.event) continue
      const reload = (s: Journey) =>
        journey(restore(content, owner, JSON.parse(JSON.stringify(checkpointFor(content, owner, 1, s)))).campaign)
      const fight = async (state: Journey, wait: boolean | 'throw') => {
        const input = journeyBattleInput(content, state)
        const stage = due(state.run)
        if (stage?.wild) expect(Object.values(input.actions!).flat()).toContain(captureActionId)
        else if (stage) expect(input.actions).toBeUndefined()
        const battle = createHostBattle(catalog, input)
        const host = new LocalBattleSystem(battle, catalog)
        const observation = observeBattle(content, state.run, host)
        try {
          await host.ready()
          for (let i = 0; i < 6; i++) {
            const actions = await host.waitForPendingDecision()
            if (battle.status === BattleStatus.Ended) break
            const stall = wait && i < (stage?.objective?.kind === 'limit' ? stage.objective.turns : 1)
            const skill = stall ? 'skill_sashui' : condition === 'protect' ? 'skill_lizhua' : 'skill_paida'
            const action =
              actions.selections[0].find(a =>
                wait === 'throw'
                  ? a.type === 'action' && a.action === captureActionId && a.option === 'master'
                  : a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === skill,
              ) ?? (condition === 'protect' ? actions.selections[0].find(a => a.type === 'switch-pet') : undefined)
            if (!action) throw Error('Missing test action')
            await host.submitAction(action)
          }
          expect(battle.status).toBe(BattleStatus.Ended)
          if (stage?.objective?.kind === 'limit') {
            if (wait) expect(battle.currentTurn).toBeGreaterThan(stage.objective.turns)
            else expect(battle.currentTurn).toBe(stage.objective.turns)
          }
          return reload((await observation.settle(state)).campaign)
        } finally {
          observation.dispose()
          await host.cleanup()
        }
      }
      return { content, road, c, reload, fight }
    }
  }
  throw Error('No valid two-battle event')
}

it('reserves only ordinary wild stops, releases declined pursuit and restores separately offered recruits', async () => {
  const { c, content, road, reload, fight } = sample('retreat')
  const slots = openSlots(content.world!, c.run)
  expect(slots).not.toContain(5)
  expect(slots).not.toContain(7)
  expect(slots).not.toContain(9)
  const ordinary = schedule(content.world!, c.run, c.run.path!)
  expect(ordinary).toHaveLength(1)
  road.actions.execute(road.choose('start'))
  const start = reload(road.actions.checkpoint.state)
  expect(start.run.spentInvites).toEqual(['outpost'])
  expect(start.run.phase.kind).toBe('battle')
  expect(() => road.actions.execute(road.choose('start'))).toThrow()
  const changed = structuredClone(start)
  changed.run.contract!.stages[1].at = 7
  expect(() => auditCampaign(content, changed)).toThrow(/contract/)
  const first = await fight(start, true)
  expect(first.run.wins).toBe(start.run.wins + 1)
  expect(first.run.coins - start.run.coins).toBe(17 + content.rewards.base(first.run.wins) * 2)
  expect(first.run.contract!.stages[1].at).toBe(first.run.wins)
  expect(first.run.report?.income).toBe(first.run.coins - start.run.coins)
  const shop = marketWindow(content, first)
  shop.actions.execute(shop.pass())
  const window = reload(shop.actions.checkpoint.state)
  const decline = roadWindow(content, window)
  expect(decline.event?.title).toBe('追击')
  decline.actions.execute(decline.choose('decline'))
  const returned = reload(decline.actions.checkpoint.state)
  expect(returned.run.contract).toBeUndefined()
  expect(roadWindow(content, returned).offers[0].stop).toEqual(
    schedule(content.world!, window.run, window.run.path!)[0],
  )
  expect(returned.run.coins).toBe(first.run.coins)
  const accept = roadWindow(content, window)
  accept.actions.execute(accept.choose('accept'))
  const next = reload(accept.actions.checkpoint.state)
  const won = await fight(next, false)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', attempt: 0, target: { species: 'pet_maoguai' } })
  expect(won.run.coins - first.run.coins).toBe(34 + content.rewards.base(won.run.wins) * 2)
  expect(reload(won)).toEqual(won)
  const recruit = captureWindow(content, won)
  recruit.actions.execute(recruit.recruit('append'))
  const joined = reload(recruit.actions.checkpoint.state)
  expect(joined.run.team.at(-1)?.species).toBe('pet_maoguai')
  expect(joined.run.coins).toBe(won.run.coins)
  const after = marketWindow(content, joined)
  const preview = roadWindow(content, after.previewRoad())
  expect(preview.actions.checkpoint.state.run).not.toHaveProperty('contract')
  preview.actions.execute(preview.reorder(joined.run.lead, 1))
  const prepared = reload(after.changeRoad(preview.actions.checkpoint.state))
  expect(prepared.run.contract).toEqual(joined.run.contract)
  const supply = marketWindow(content, prepared)
  const onward = roadWindow(content, supply.previewRoad())
  onward.actions.execute(onward.proceed(onward.offers[0].key))
  const battle = reload(supply.changeRoad(onward.actions.checkpoint.state))
  expect(battle.run.phase.kind).toBe('battle')
  expect(battle.run.contract).toBeUndefined()
  after.actions.execute(after.pass())
  expect(after.actions.checkpoint.state.run).not.toHaveProperty('contract')
  const finished = reload(after.actions.checkpoint.state)
  expect(finished.run.contract).toBeUndefined()
  expect(finished.profile).toEqual(won.profile)
  expect(finished.run.spentInvites).toEqual(['outpost'])
})
it('can cancel a saved optional pursuit before arrival without spending a battle or undoing its rescue', async () => {
  const { c, content, road, reload, fight } = sample('retreat', 1)
  expect(road.actions.canExecute(road.cancelContract())).toBe(false)
  road.actions.execute(road.choose('start'))
  const first = await fight(reload(road.actions.checkpoint.state), true)
  const shop = marketWindow(content, first)
  const pending = roadWindow(content, shop.previewRoad())
  pending.actions.execute(pending.cancelContract())
  const duringSupply = reload(shop.changeRoad(pending.actions.checkpoint.state))
  expect(duringSupply.run.contract).toBeUndefined()
  expect(duringSupply.run.phase).toEqual(shop.actions.checkpoint.state.run.phase)
  expect(duringSupply.run.statistics?.choices).toEqual(first.run.statistics?.choices)
  shop.actions.execute(shop.pass())
  const saved = reload(shop.actions.checkpoint.state)
  const wait = roadWindow(content, saved)
  expect(wait.contract).toMatchObject({ arrived: false, stage: { optional: true } })
  expect(wait.actions.canExecute(wait.cancelContract())).toBe(true)
  wait.actions.execute(wait.cancelContract())
  const canceled = reload(wait.actions.checkpoint.state)
  expect(canceled.run.contract).toBeUndefined()
  expect(canceled.run.wins).toBe(c.run.wins + 1)
  expect(canceled.run.coins).toBe(first.run.coins)
  expect(canceled.profile).toEqual(first.profile)
  expect(canceled.run.spentInvites).toEqual(['outpost'])
  expect(roadWindow(content, canceled).offers.map(o => o.stop)).toEqual(
    schedule(content.world!, canceled.run, canceled.run.path!),
  )
  expect(() => wait.actions.execute(wait.cancelContract())).toThrow()

  let onward = saved
  const destination = saved.run.contract!.stages[1]
  while (onward.run.wins < destination.at) {
    const travel = roadWindow(content, onward)
    expect(travel.event).toBeUndefined()
    travel.actions.execute(travel.proceed(travel.offers[0].key))
    let result = await fight(reload(travel.actions.checkpoint.state), false)
    if (result.run.phase.kind === 'capture') {
      const capture = captureWindow(content, result)
      capture.actions.execute(capture.pass())
      result = reload(capture.actions.checkpoint.state)
    }
    const reward = marketWindow(content, result)
    reward.actions.execute(reward.pass())
    onward = reload(reward.actions.checkpoint.state)
    expect(onward.run.contract).toEqual(saved.run.contract)
  }
  expect(roadWindow(content, onward).event?.title).toBe(destination.title)
})

it.each(['limit', 'protect'] as const)(
  'continues after missing the %s objective and awards only normal victory income',
  async condition => {
    const { content, road, reload, fight } = sample(condition)
    road.actions.execute(road.choose('start'))
    const start = reload(road.actions.checkpoint.state)
    const result = await fight(start, true)
    expect(result.run.wins).toBe(start.run.wins + 1)
    expect(result.run.phase.kind).not.toBe('recruit')
    if (condition === 'protect') expect(result.run.team[0].hp).toBe(0)
    expect(result.run.coins - start.run.coins).toBe(content.rewards.base(result.run.wins) * 2)
  },
)

it('awards recruitment and the bonus on the last allowed turn', async () => {
  const { content, road, reload, fight } = sample('limit')
  road.actions.execute(road.choose('start'))
  const start = reload(road.actions.checkpoint.state)
  const result = await fight(start, false)
  expect(result.run.phase.kind).toBe('recruit')
  expect(result.run.coins - start.run.coins).toBe(17 + content.rewards.base(result.run.wins) * 2)
})

it('keeps the normal guest recruit when only the wager was missed', async () => {
  const { content, road, reload, fight } = sample('limit', 0, true)
  road.actions.execute(road.choose('wager'))
  const start = reload(road.actions.checkpoint.state)
  const result = await fight(start, true)
  expect(result.run.phase.kind).toBe('recruit')
  expect(result.run.coins - start.run.coins).toBe(content.rewards.base(result.run.wins) * 2)
})

it('ends the expedition when the protected lead is the last survivor and falls', async () => {
  const { road, reload, fight } = sample('protect')
  road.actions.execute(road.choose('start'))
  const start = reload(road.actions.checkpoint.state)
  start.run.team[1].hp = 0
  const result = await fight(start, true)
  expect(result.run.phase.kind).toBe('failed')
  expect(result.run.wins).toBe(start.run.wins)
  expect(result.run.coins).toBe(start.run.coins)
})

it.each(['combat', 'victory'] as const)(
  'keeps a single wild opener but restores the intended partner moves through %s capture',
  async timing => {
    const { content, road, reload, fight } = sample('wild')
    road.actions.execute(road.choose('start'))
    const start = reload(addCapsules(road.actions.checkpoint.state, 'master'))
    expect(start.run.phase).toMatchObject({
      kind: 'battle',
      encounter: { kind: 'wild', enemies: [{ skills: ['skill_lizhua'] }] },
    })
    let result = await fight(start, timing === 'combat' ? 'throw' : false)
    if (timing === 'victory') {
      expect(result.run.phase.kind).toEqual('capture')
      expect(result.run.missed).toBeUndefined()
      const capture = captureWindow(content, result)
      capture.actions.execute(capture.throwBall('master'))
      result = reload(capture.actions.checkpoint.state)
    }
    expect(result.run.capsules.master).toBe(0)
    expect(result.run.phase).toMatchObject({
      kind: 'recruit',
      attempt: 1,
      target: { skills: ['skill_lizhua', 'skill_zhuangji'] },
    })
    expect(result.run.coins - start.run.coins).toBe(17 + content.rewards.base(result.run.wins))
  },
)

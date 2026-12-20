import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { createCatalog, createEffects, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { individualValueSpread, type RegisteredActionSelection } from '@arcadia-eternity/const'
import {
  inventory,
  prepareExpedition,
  collect,
  newProfile,
  depart,
  createMember,
  enterBattle,
  journeyBattleInput,
  observeBattle,
  expeditionExtension as ext,
  addCapsules,
  captureActionId,
  captureWindow,
} from '../src'
import { data, config, groups, index } from './base'
const content = prepareExpedition({ config, groups }, data, index.revision, index.effectIds)

const catalog = createContentCatalog(ext.extend(data), ext.revision, ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  actions: ext.actions,
}))
function start(baseChance: number) {
  const starter = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_shuipao'] }
  const profile = collect(content, newProfile('items'), { ...starter, ivs: individualValueSpread(24) }, 'starter')
  const initial = depart(content, { profile, run: null, attempts: 0 }, 'supply', [starter], {
    budget: 10,
    stories: ['joseph'],
    level: 30,
  })
  const enemy = createMember(content, 'encounter', {
    name: '休休',
    species: 'pet_xiuxiu',
    level: 6,
    nature: 'Hardy',
    skills: ['skill_lizhua'],
    ivs: individualValueSpread(15),
  })
  return enterBattle(addCapsules(initial, 'master'), {
    kind: 'wild',
    id: 'meadow',
    enemies: [enemy],
    capture: { baseChance },
  })
}

it('grants inventory only to the selected seat, pays for missed throws, restores and settles a catch once', async () => {
  const c = start(0.00001)
  const input = journeyBattleInput(content, c)
  expect(() => createHostBattle(createOfficialContent(data, 'ordinary'), input)).toThrow(
    'Unknown or duplicate turn action',
  )
  const make = () => new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  let host = make()
  let observer = observeBattle(content, c.run, host)
  const choices = async () => {
    const pending = await host.waitForPendingDecision()
    return pending.selections[0].filter(
      (s): s is RegisteredActionSelection => s.type === 'action' && s.action === captureActionId,
    )
  }
  const use = async (option: string) => {
    const action = (await choices()).find(s => s.option === option)
    expect(action).toBeDefined()
    await host.submitAction(action!)
  }
  try {
    await host.ready()
    expect((await choices()).map(s => s.option)).toEqual(['regular', 'master'])
    const before = await host.getState(undefined, true)
    expect((await host.getAvailableSelection(before.players[1].id)).some(s => s.type === 'action')).toBe(false)
    await use('regular')
    const after = await choices()
    expect(after.map(s => s.option)).toEqual(['regular', 'master'])
    const next = await host.getState(undefined, true)
    expect(next.currentTurn).toBe(before.currentTurn + 1)
    expect(inventory(next.players[0]).count('regular')).toBe(4)
    const snapshot = await host.createRuntimeSnapshot()
    observer.dispose()
    await host.cleanup()
    host = make()
    observer = observeBattle(content, c.run, host)
    await host.restoreRuntimeSnapshot(snapshot)
    await host.ready()
    expect((await choices()).map(s => s.option)).toEqual(['regular', 'master'])
    await use('master')
    const result = await observer.settle(c)
    expect(result.campaign.run).toMatchObject({
      wins: 1,
      phase: { kind: 'recruit', attempt: 2 },
      capsules: { regular: 4, master: 0 },
    })
    expect(result.campaign.profile.collection.xiuxiu.captured).toBe(1)
    expect(result.campaign.profile.wins).toBe(1)
    expect(c.run.capsules.regular).toBe(5)
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})
it('keeps a post-victory capture option after a miss and a normal knockout', async () => {
  const c = start(0.00001)
  const host = new LocalBattleSystem(createHostBattle(catalog, journeyBattleInput(content, c)), catalog)
  const observer = observeBattle(content, c.run, host)
  try {
    await host.ready()
    const first = await host.waitForPendingDecision()
    await host.submitAction(first.selections[0].find(s => s.type === 'action' && s.option === 'regular')!)
    const second = await host.waitForPendingDecision()
    await host.submitAction(second.selections[0].find(s => s.type === 'use-skill')!)
    const { campaign } = await observer.settle(c)
    expect(campaign.run.phase.kind).toBe('capture')
    expect(campaign.run.capsules.regular).toBe(4)
    expect(campaign.profile.collection.xiuxiu).toBeUndefined()
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})

it.each(['trainer', 'leader', 'final'] as const)(
  'prevents bypassing a %s battle with a forged capsule command',
  async kind => {
    const c = start(1)
    if (c.run.phase.kind !== 'battle') throw Error('Missing encounter')
    const { enemies } = c.run.phase.encounter
    const trainer = enterBattle(
      { ...c, run: { ...c.run, wins: kind === 'final' ? 59 : 0, phase: { kind: 'road' } } },
      { kind, id: 'rival', enemies, capture: kind === 'trainer' ? undefined : { baseChance: 1 } },
    )
    const input = journeyBattleInput(content, trainer)
    const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
    try {
      await host.ready()
      const choices = (await host.waitForPendingDecision()).selections[0]
      const items = choices.filter(s => s.type === 'action')
      expect(items).toEqual([])
      const player = (await host.getState(undefined, true)).players[0]
      expect(inventory(player).present).toBe(false)
      await expect(
        host.submitAction({ player: player.id, type: 'action', action: captureActionId, option: 'master' }),
      ).rejects.toThrow()
      expect(trainer.run.capsules.master).toBe(1)
    } finally {
      await host.cleanup()
    }
  },
)

it('closes both capture windows after spending the last capsule and carries zero forward', async () => {
  const c = start(0.00001)
  const last = { ...c, run: { ...c.run, capsules: { ...c.run.capsules, regular: 1, master: 0 } } }
  const host = new LocalBattleSystem(createHostBattle(catalog, journeyBattleInput(content, last)), catalog)
  const result = observeBattle(content, last.run, host)
  try {
    await host.ready()
    const first = (await host.waitForPendingDecision()).selections[0]
    const regular = first.find(s => s.type === 'action' && s.option === 'regular')
    if (!regular) throw Error('Expected a capsule')
    await host.submitAction(regular)
    const second = (await host.waitForPendingDecision()).selections[0]
    expect(second.some(s => s.type === 'action')).toBe(false)
    expect(inventory((await host.getState(undefined, true)).players[0]).count('regular')).toBe(0)
    await host.submitAction(second.find(s => s.type === 'use-skill')!)
    const { campaign } = await result.settle(last)
    expect(campaign.run.capsules.regular).toBe(0)
    expect(campaign.run.phase.kind).toBe('reward')
    expect(campaign.profile.collection.xiuxiu).toBeUndefined()
  } finally {
    result.dispose()
    await host.cleanup()
  }
})

it.each([
  [0.2, 1, 0.3],
  [0.85, 3, 1],
])('applies the catcher to both capture windows and caps the base rate', async (baseChance, stacks, expected) => {
  const c = start(baseChance)
  c.run.relics = { 'advanced-catcher': stacks }
  const input = journeyBattleInput(content, c)
  const permit = Object.values(input.options!.opening!.players!)
    .flatMap(p => p.marks ?? [])
    .find(m => m.baseId === 'expedition/capture-permit')
  expect(permit?.params?.chance).toBeCloseTo(expected)
  const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const observer = observeBattle(content, c.run, host)
  try {
    await host.ready()
    const turn = (await host.waitForPendingDecision()).selections[0]
    await host.submitAction(turn.find(s => s.type === 'use-skill')!)
    const { campaign } = await observer.settle(c)
    const phase = campaign.run.phase
    expect(phase.kind).toBe('capture')
    if (phase.kind !== 'capture') throw Error('Missing capture')
    expect(phase.baseChance).toBeCloseTo(expected)
    if (expected === 1) {
      const window = captureWindow(content, campaign)
      window.actions.execute(window.throwBall('regular'))
      expect(window.actions.checkpoint.state.run.phase.kind).toBe('recruit')
      expect(window.actions.checkpoint.state.run.capsules.regular).toBe(4)
    }
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})

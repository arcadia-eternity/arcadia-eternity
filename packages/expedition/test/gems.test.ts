import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds } from '@arcadia-eternity/data-pack-base/metadata'
import {
  battleInput,
  collect,
  createMember,
  defineSkillGems,
  depart,
  enterBattle,
  marketWindow,
  newProfile,
  observeBattle,
  journey,
  restore,
  checkpointFor,
  type Journey,
  registerExpedition,
  registerRewards,
  standardEconomy,
  standardGems,
} from '../src'
import { config, groups, data } from './base'

const gems = defineSkillGems(standardGems)
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'gems.test', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const rest = registerRewards({ ...standardEconomy, revision: 'gem-test', items: gems.rewards(index), relics: [] })
const content = registerExpedition(index, groups, config, rest)
const base = {
  name: '迪兰',
  nature: 'Hardy',
  family: 'dilan',
  skills: ['skill_shuipao'],
  ivs: individualValueSpread(15),
}
function party() {
  const profile = collect(content, newProfile('gems'), base, 'starter')
  return depart(content, { profile, attempts: 0, run: null }, 'run', [base], {
    budget: 10,
    level: 15,
    stories: ['joseph', 'satan'],
  })
}
it('applies two native gem modifiers to exactly one skill on one owner, even after snapshot restore', async () => {
  let c = party()
  for (const gem of ['force', 'heavy']) {
    const foe = createMember(content, 'foe-' + gem, {
      species: 'pet_xiuxiu',
      name: '休休',
      level: 3,
      skills: ['skill_lizhua'],
      nature: 'Hardy',
      ivs: base.ivs,
    })
    const sent = enterBattle(c, { id: 'training-' + gem, kind: 'trainer', enemies: [foe] })
    const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(sent.run)), catalog)
    const observation = observeBattle(content, sent.run, host)
    try {
      await host.ready()
      const pending = await host.waitForPendingDecision()
      const move = pending.selections[0].find(a => a.type === 'use-skill')
      if (!move) throw Error('Water move unavailable')
      await host.submitAction(move)
      await host.waitForPendingDecision()
      const state = await host.getState(undefined, true)
      expect(state.players[1].teamAlives).toBe(0)
      const outcome = await observation.settle(sent)
      c = outcome.campaign
      expect(c.run.phase.kind).toBe('reward')
    } finally {
      observation.dispose()
      await host.cleanup()
    }
    const m = marketWindow(content, c)
    const key = 'gem.' + gem
    const owner = { platform: 'lamp', account: 'integration' } as const
    const stored = checkpointFor(content, owner, c.run.wins, m.actions.checkpoint.state)
    const recovered: Journey = journey(restore(content, owner, JSON.parse(JSON.stringify(stored))).campaign)
    const phase = recovered.run.phase
    if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing rewards')
    const target = phase.offers.bound[key]
    const restored = marketWindow(content, recovered)
    expect(() => restored.actions.execute(restored.take(key, foe.id + '/skill_shuipao'))).toThrow()
    restored.actions.execute(restored.take(key, target))
    c = restored.actions.checkpoint.state
    expect(rest.item(key).targets(c.run)).toHaveLength(0)
  }
  const skills = ['skill_shuipao', 'skill_paida']
  c.run.team[0].skills = skills
  const opponent = createMember(content, 'opponent', {
    species: 'pet_dilan',
    level: 15,
    name: base.name,
    ivs: base.ivs,
    nature: base.nature,
    skills,
  })
  const ready = enterBattle(c, { id: 'mirror', enemies: [opponent], kind: 'trainer' })
  const input = battleInput(ready.run)
  let host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const ordinary = createOfficialContent(data, 'base-control')
  const control = new LocalBattleSystem(
    createHostBattle(ordinary, { ...input, options: { ...input.options, opening: undefined } }),
    ordinary,
  )
  async function moves(system: LocalBattleSystem) {
    await system.ready()
    await system.waitForPendingDecision()
    return (await system.getState(undefined, true)).players.map(p =>
      p.team![0].skills!.map(s => [s.baseId, s.power, s.priority]),
    )
  }
  try {
    const baseState = await moves(control)
    const actual = await moves(host)
    expect(actual[1]).toEqual(baseState[1])
    expect(actual[0][1]).toEqual(baseState[0][1])
    expect(baseState[0][0]).toEqual(['skill_shuipao', 60, 0])
    expect(actual[0][0]).toEqual(['skill_shuipao', 99, -1])
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
    await host.restoreRuntimeSnapshot(snapshot)
    expect(await moves(host)).toEqual(actual)
    expect(await moves(control)).toEqual(baseState)
  } finally {
    await host.cleanup()
    await control.cleanup()
  }
})

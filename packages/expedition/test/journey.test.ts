import { expect, it } from 'vitest'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleStatus, individualValueSpread } from '@arcadia-eternity/const'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import {
  addCapsules,
  battleInput,
  captureWindow,
  checkpointFor,
  collect,
  commitCheckpoint,
  createMember,
  depart,
  enterBattle,
  journey,
  newProfile,
  observeBattle,
  restore,
  type Journey,
  type Checkpoint,
  type SaveStore,
} from '../src'
import { content, data } from './base'

const catalog = createOfficialContent(data, 'base-integration')
const scope = { platform: 'lamp', account: 'test-user' } as const
const start = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida', 'skill_shuipao'] }
const rules = { budget: 10, level: 20, stories: ['joseph', 'satan'] }
function fresh(seed = 'first') {
  const initial = collect(content, newProfile('collection'), { ...start, ivs: individualValueSpread(24) }, 'starter')
  return depart(content, { attempts: 0, profile: initial, run: null }, seed, [start], rules)
}
function wild(c: Journey) {
  const enemy = createMember(content, 'wild-' + c.run.wins, {
    name: '休休',
    species: 'pet_xiuxiu',
    level: 5,
    nature: 'Hardy',
    skills: ['skill_lizhua'],
    ivs: individualValueSpread(15),
  })
  return enterBattle(c, { kind: 'wild', id: 'field', enemies: [enemy], capture: { baseChance: 0.05 } })
}
function host(c: Journey) {
  return new LocalBattleSystem(createHostBattle(catalog, battleInput(c.run)), catalog)
}

async function finish(c: Journey, restoreAtWindow = false) {
  let system = host(c)
  let watch = observeBattle(content, c.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    if (restoreAtWindow) {
      const snapshot = await system.createRuntimeSnapshot()
      const cp = restore(content, scope, JSON.parse(JSON.stringify(checkpointFor(content, scope, 0, c, snapshot))))
      watch.dispose()
      await system.cleanup()
      c = journey(cp.campaign)
      system = host(c)
      watch = observeBattle(content, c.run, system)
      await system.restoreRuntimeSnapshot(cp.battle!)
      await system.ready()
    }
    for (let i = 0; i < 20; i++) {
      const pending = await system.waitForPendingDecision()
      const state = await system.getState(undefined, true)
      if (state.status === BattleStatus.Ended) break
      const player = state.players[0]
      const active = player.team!.find(p => p.id === player.activePet)!
      const moves = pending.selections[0].filter(s => s.type === 'use-skill')
      const water = moves.find(m => active.skills!.some(s => s.id === m.skill && s.baseId === 'skill_shuipao'))
      await system.submitAction(water ?? moves[0])
    }
    expect((await system.getState()).status).toBe(BattleStatus.Ended)
    const result = await watch.settle(c)
    await expect(watch.settle(result.campaign)).rejects.toThrow()
    return result
  } finally {
    watch.dispose()
    await system.cleanup()
  }
}
it('restores a native decision and resolves identical wins before offering a capture', async () => {
  const c = wild(fresh())
  const direct = await finish(c)
  expect(direct.campaign.run.phase.kind).toBe('capture')
  expect(direct.campaign.profile.wins).toBe(1)
  expect(await finish(c, true)).toEqual(direct)
})
it('keeps the battlefield result separate from catching, recruitment and the next battle', async () => {
  const c = wild(addCapsules(fresh(), 'master'))
  const { campaign } = await finish(c)
  const { actions, throwBall, recruit } = captureWindow(content, campaign)
  expect(() => actions.execute(throwBall('ultra'))).toThrow()
  actions.execute(throwBall('master'))
  const caught = actions.checkpoint.state
  expect(caught.run.capsules.master).toBe(0)
  expect(caught.profile.collection.xiuxiu.captured).toBe(1)
  expect(caught.run.team).toHaveLength(1)
  expect(() => actions.execute(throwBall('regular'))).toThrow()
  actions.execute(recruit('append'))
  const after = actions.checkpoint.state
  expect(after.run.team).toHaveLength(2)
  expect(after.run.phase.kind).toBe('reward')
  const replay = captureWindow(content, campaign)
  for (const record of actions.records) replay.actions.replay(record)
  expect(replay.actions.checkpoint).toEqual(actions.checkpoint)
  expect(() => replay.actions.replay(actions.records[0])).toThrow()
})
it('applies opening health ratios while omitting fainted members, and leaves eggs alone on defeat', async () => {
  const c = fresh()
  const other = collect(
    content,
    c.profile,
    { family: 'xiuxiu', nature: 'Hardy', ivs: individualValueSpread(18) },
    'capture',
  )
  const team = depart(
    content,
    { profile: other, attempts: 0, run: null },
    'carry',
    [start, { family: 'xiuxiu', nature: 'Hardy', name: '休休', skills: ['skill_lizhua'] }],
    rules,
  )
  team.run.team[0].hp = 0
  team.run.team[1].hp = 0.4
  team.run.lead = team.run.team[1].id
  const sent = wild(team)
  const system = host(sent)
  const watch = observeBattle(content, sent.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    const player = (await system.getState(undefined, true)).players[0]
    expect(player.team).toHaveLength(1)
    expect(player.activePet).toBe(team.run.lead)
    expect(player.team![0].currentHp).toBe(Math.round(player.team![0].maxHp * 0.4))
    await system.submitAction({ type: 'surrender', player: player.id })
    const result = await watch.settle(sent)
    expect(result.campaign.run.phase.kind).toBe('failed')
    expect(result.campaign.profile).toEqual(sent.profile)
    expect(result.campaign.run.team[0].hp).toBe(0)
    const again = depart(content, result.campaign, 'new', [start], rules)
    expect(again.run.team[0].hp).toBe(1)
    expect(again.run.wins).toBe(0)
    expect(again.profile.collection.xiuxiu).toEqual(other.collection.xiuxiu)
  } finally {
    watch.dispose()
    await system.cleanup()
  }
})
it('rejects another owner, platform, old content, incomplete checkpoints and duplicate awards', async () => {
  const c = fresh()
  let disk: Checkpoint | null = null
  const store: SaveStore = {
    owner: scope,
    async read() {
      return disk
    },
    async compareAndSet(expected, next) {
      if (expected !== (disk?.sequence ?? null)) return false
      disk = structuredClone(next)
      return true
    },
  }
  const first = await commitCheckpoint(store, content, null, c)
  const next = await commitCheckpoint(store, content, first, wild(c))
  await expect(commitCheckpoint(store, content, first, c)).rejects.toThrow(/Stale/)
  expect(restore(content, scope, await store.read())).toEqual(next)
  expect(() => restore(content, { ...scope, platform: 'toy' }, first)).toThrow()
  expect(() => restore(content, { ...scope, account: 'other' }, first)).toThrow()
  expect(() => restore(content, scope, { ...first, version: 2 })).toThrow()
  expect(() => restore(content, scope, { ...first, revision: 'other' })).toThrow()
  expect(() => restore(content, scope, { ...first, campaign: { run: null } })).toThrow()
})
it('derives stories from seeds and refuses unearned moves or excess departure costs', () => {
  const stories = Array.from({ length: 50 }, (_, n) => fresh(String(n)).run.story)
  expect(new Set(stories)).toEqual(new Set(rules.stories))
  expect(fresh('x')).toEqual(fresh('x'))
  const init = { profile: fresh().profile, attempts: 0, run: null }
  expect(() => depart(content, init, 'x', [{ ...start, skills: ['skill_dixiulazhinu'] }], rules)).toThrow()
  expect(() => depart(content, init, 'x', [start], { ...rules, budget: 1 })).toThrow()
})
it('continues the original sequence after a failed throw without replaying a spent capsule', async () => {
  const { campaign } = await finish(wild(fresh('retry')))
  const first = captureWindow(content, campaign)
  first.actions.execute(first.throwBall('regular'))
  const spent = first.actions.checkpoint.state
  expect(spent.run.phase.kind).toBe('capture')
  expect(spent.run.capsules.regular).toBe(4)
  const save = checkpointFor(content, scope, 1, spent)
  const restored = captureWindow(content, journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign))
  expect(() => restored.actions.replay(first.actions.records[0])).toThrow(/sequence/)
  restored.actions.execute(restored.pass())
  expect(restored.actions.checkpoint.state.run.phase.kind).toBe('reward')
  expect(restored.actions.checkpoint.state.profile).toEqual(campaign.profile)
})

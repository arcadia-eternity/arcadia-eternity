import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { BattleMessageType as Event, individualValueSpread, type BattleMessage } from '@arcadia-eternity/const'
import {
  prepareExpedition,
  collect,
  newProfile,
  depart,
  createMember,
  enterBattle,
  journeyBattleInput,
  expeditionExtension as ext,
  captureActionId,
  pivotActionId,
} from '../src'
import { data, config, groups, index } from './base'

const content = prepareExpedition(
  { config, groups },
  data,
  index.revision,
  index.effectIds,
  officialEffectMarkRelations,
)
const catalog = createContentCatalog(ext.extend(data), ext.revision, ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  actions: ext.actions,
}))
const water = 'skill_shuipao',
  strike = 'skill_paida',
  splash = 'skill_sashui',
  defend = 'skill_shuiliuhuti',
  climax = 'skill_wujindaxuanwo',
  blood = 'skill_shixue'
type Gems = Record<string, string[]>
function expedition(gems: Gems, teammate: Gems = {}) {
  const starter = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: [water] }
  const ivs = individualValueSpread(20)
  const profile = collect(content, newProfile('switch-test'), { ...starter, ivs }, 'starter')
  const c = depart(content, { profile, run: null, attempts: 0 }, 'swap', [starter], {
    budget: 10,
    level: 20,
    stories: ['joseph'],
  })
  const extra = (name: string, level: number, skills: string[]) =>
    createMember(content, name, {
      species: 'pet_xiuxiu',
      nature: 'Hardy',
      name,
      level,
      skills,
      ivs,
    })
  const second = extra('换入', 20, [strike])
  second.gems = teammate
  c.run.team.push(second)
  c.run.team[0].skills = [...new Set([...Object.values(gems).flat(), strike, climax])]
  c.run.team[0].gems = gems
  return enterBattle(c, {
    id: 'switch',
    kind: 'wild',
    enemies: [extra('对手', 80, ['skill_qili'])],
    capture: { baseChance: 0.25 },
  })
}
function battle(gems: Gems, teammate: Gems = {}, rage = 50, mastery = false, silence = false, forced = false) {
  const c = expedition(gems, teammate)
  if (mastery) c.run.team[0].partnerGems = { mastery: 1 }
  if (forced) {
    c.run.team[0].hp = 0.01
    c.run.team[1].level = 75
    if (c.run.phase.kind !== 'battle') throw Error('Expected battle')
    c.run.phase.encounter.enemies[0].skills = [strike]
  }
  const input = journeyBattleInput(content, c)
  const opening = input.options!.opening!
  const player = Object.keys(opening.players!)[0]
  if (silence) opening.pets![c.run.lead].marks!.push({ baseId: 'mark_chenmo', duration: 1 })
  if (forced) {
    opening.players![Object.keys(input.controllers!)[0]] = { rage: 100 }
  }
  const create = () =>
    new LocalBattleSystem(
      createHostBattle(catalog, {
        ...input,
        options: {
          ...input.options,
          opening: { ...opening, players: { [player]: { ...opening.players![player], rage } } },
        },
      }),
      catalog,
    )
  let host = create()
  const history: BattleMessage[] = []
  const listen = () => host.BattleEvent(e => history.push(e))
  listen()
  const choices = async () => (await host.waitForPendingDecision()).selections[0]
  const state = async () => (await host.getState(undefined, true)).players[0]
  const ready = async () => {
    await host.ready()
    await choices()
  }
  async function play(key: string) {
    const actions = await choices()
    const p = await state()
    const move = p.team!.find(m => m.id === p.activePet)!.skills!.find(m => m.baseId === key)
    const action = actions.find(a =>
      key === 'switch'
        ? a.type === 'switch-pet'
        : key === 'pivot'
          ? a.type === 'action' && a.action === pivotActionId
          : a.type === 'use-skill' && a.skill === move?.id,
    )
    if (!action) throw Error('Not available: ' + key + ' ' + JSON.stringify(actions))
    history.length = 0
    await host.submitAction(action)
    await choices()
    return state()
  }
  async function restore() {
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    host = create()
    listen()
    await host.restoreRuntimeSnapshot(snapshot)
    await ready()
  }
  return { c, ready, choices, state, play, history, restore, close: () => host.cleanup() }
}

it('limits support offers to moves with actual gains, stat directions, a finisher or a teammate', () => {
  const c = expedition({})
  const a = c.run.team[0]
  a.skills = [blood, splash, defend, strike, climax]
  const offers = (g: string) =>
    content.rewards
      .item('gem.' + g)
      .targets(c.run)
      .filter(k => k.startsWith(a.id + '/'))
      .map(k => k.split('/')[1])
  expect(offers('charge')).toEqual([defend])
  expect(offers('retain')).toEqual([blood])
  expect(offers('reserve-power')).toEqual([blood])
  expect(offers('cover')).toEqual([splash, strike])
  expect(offers('relay')).toEqual([defend])
  expect(offers('pivot')).toEqual([splash, strike])
  expect(offers('engage')).toEqual([strike])
  c.run.team.pop()
  a.skills.pop()
  for (const g of ['relay', 'retain', 'engage', 'cover', 'pivot', 'charge']) expect(offers(g)).toEqual([])
})
it('binds a pivot and a capsule to distinct options, permits an ordinary cast, then switches exactly once after restoration', async () => {
  const b = battle({ pivot: [splash] })
  try {
    await b.ready()
    const choices = await b.choices()
    expect(choices.some(a => a.type === 'action' && a.action === captureActionId)).toBe(true)
    expect(choices.some(a => a.type === 'action' && a.action === pivotActionId)).toBe(true)
    const active = (await b.state()).activePet
    expect((await b.play(splash)).activePet).toBe(active)
    await b.restore()
    const before = (await b.state()).rage
    const after = await b.play('pivot')
    expect(after.activePet).toBe(b.c.run.team[1].id)
    expect(after.rage).toBe(Math.floor((before - 10) * 0.8) + 15)
    expect(b.history.filter(e => e.type === Event.SkillUse && e.data.user === after.activePet)).toHaveLength(0)
    expect(b.history.filter(e => e.type === Event.PetSwitch)).toHaveLength(1)
    await b.restore()
    await b.play('switch')
    expect((await b.choices()).some(a => a.type === 'action' && a.action === pivotActionId)).toBe(false)
  } finally {
    await b.close()
  }
})
it('grants one stage on relay and makes a discounted climax selectable across a save', async () => {
  const b = battle({ relay: [defend], charge: [defend] }, {}, 90)
  try {
    await b.ready()
    const p = await b.play(defend)
    expect(p.rage).toBe(85)
    expect(p.team![0].skills!.find(s => s.baseId === climax)!.rage).toBe(85)
    await b.restore()
    expect(
      (await b.choices()).some(
        a => a.type === 'use-skill' && a.skill === p.team![0].skills!.find(s => s.baseId === climax)!.id,
      ),
    ).toBe(true)
    const switched = await b.play('switch')
    expect(switched.team![1].marks.filter(m => m.baseId.startsWith('stat_stage_')).map(m => m.baseId)).toEqual([
      'stat_stage_def_up',
    ])
    await b.play('switch')
    await b.play(defend)
    const again = await b.play('switch')
    const stages = (player: typeof again) => player.team![1].marks.filter(m => m.baseId.startsWith('stat_stage_'))
    expect(stages(again)).toEqual(stages(switched))
    expect(b.history.some(e => e.type === Event.EffectApply && e.data.effect === 'expedition/gem/relay-pass')).toBe(
      false,
    )
  } finally {
    await b.close()
  }
})
it.each([100, 70])('spends charge only on a paid climax and restores the %i cost', async cost => {
  const b = battle({ charge: [defend] }, {}, cost - 10, cost === 70)
  try {
    await b.ready()
    await b.play(defend)
    await b.restore()
    const p = await b.play(climax)
    expect(p.team![0].skills!.find(s => s.baseId === climax)!.rage).toBe(cost)
    const actor = b.c.run.lead
    expect(b.history.some(e => e.type === Event.SkillUse && e.data.user === actor && e.data.rage === cost - 15)).toBe(
      true,
    )
    expect((await b.play(defend)).team![0].skills!.find(s => s.baseId === climax)!.rage).toBe(cost)
  } finally {
    await b.close()
  }
})
it('applies cover to the replacement only, with engage before a faster opponent on the first move', async () => {
  const b = battle({ cover: [splash] }, { engage: [strike] })
  try {
    await b.ready()
    await b.play(splash)
    await b.restore()
    const p = await b.play('switch')
    const m = p.team![1]
    expect(m.marks.find(s => s.baseId === 'expedition/shield/cover')?.stack).toBe(Math.floor(m.maxHp * 0.15))
    await b.restore()
    await b.play(strike)
    const first = () => b.history.find(e => e.type === Event.SkillUse)
    expect(first()).toMatchObject({ data: { user: m.id } })
    await b.play(strike)
    expect(first()).not.toMatchObject({ data: { user: m.id } })
  } finally {
    await b.close()
  }
})
it.each([20, 100])('requires positive rage gain to waive the next paid switch at %i opening rage', async rage => {
  const b = battle({ retain: [blood] }, {}, rage)
  try {
    await b.ready()
    const p = await b.play(blood)
    await b.restore()
    const next = await b.play('switch')
    expect(next.rage).toBe(rage === 100 ? 95 : p.rage + 15)
  } finally {
    await b.close()
  }
})
it('only grants reserve power for a different attack on the immediately following turn', async () => {
  const b = battle({ 'reserve-power': [blood] }, {}, 20)
  const plain = battle({ retain: [blood] }, {}, 20)
  function damage(messages: BattleMessage[]) {
    const hit = messages.find(e => e.type === Event.Damage && e.data.actorId === b.c.run.lead)
    if (hit?.type !== Event.Damage)
      throw Error('Missing strike: ' + JSON.stringify(messages.filter(e => e.type === Event.Damage)))
    return hit.data.damage
  }
  try {
    await b.ready()
    await b.play(blood)
    await b.restore()
    const fires = () =>
      b.history.filter(e => e.type === Event.EffectApply && e.data.effect === 'expedition/gem/reserve-power')
    await b.play(strike)
    expect(fires()).toHaveLength(1)
    await plain.ready()
    await plain.play(blood)
    await plain.play(strike)
    expect(damage(b.history)).toBeGreaterThan(damage(plain.history))
    await b.play(strike)
    expect(fires()).toHaveLength(0)
  } finally {
    await plain.close()
    await b.close()
  }
})

it('does not turn a disabled move into an available registered action', async () => {
  const b = battle({ pivot: [splash] }, {}, 50, false, true)
  try {
    await b.ready()
    const id = (await b.state()).team![0].skills!.find(s => s.baseId === splash)!.id
    const actions = await b.choices()
    expect(actions.some(a => a.type === 'use-skill' && a.skill === id)).toBe(false)
    expect(actions.some(a => a.type === 'action' && a.action === pivotActionId)).toBe(false)
    expect(actions.some(a => a.type === 'action' && a.action === captureActionId)).toBe(true)
  } finally {
    await b.close()
  }
})

it('does not spend a pivot when the requested weakness did not land', async () => {
  const b = battle({ pivot: [strike] })
  try {
    await b.ready()
    expect((await b.play('pivot')).activePet).toBe(b.c.run.lead)
    expect((await b.choices()).some(a => a.type === 'action' && a.action === pivotActionId)).toBe(true)
    expect(b.history.some(e => e.type === Event.PetSwitch)).toBe(false)
  } finally {
    await b.close()
  }
})

it('keeps real rage gain on a gem eligible and requires a teammate for follow-through', () => {
  const c = expedition({
    reflux: [strike],
    'recycle-ruodianjihao': ['skill_haixiaolianji'],
    'resource-ruodianjihao': ['skill_lizhua'],
  })
  const a = c.run.team[0]
  a.skills.push(water)
  expect(content.rewards.item('gem.retain').targets(c.run)).toContain(a.id + '/' + strike)
  expect(content.rewards.item('gem.reserve-power').targets(c.run)).toContain(a.id + '/' + strike)
  expect(content.rewards.item('gem.reserve-power').targets(c.run)).toContain(a.id + '/skill_haixiaolianji')
  expect(content.rewards.item('gem.retain').targets(c.run)).toContain(a.id + '/skill_haixiaolianji')
  expect(content.rewards.item('gem.pivot').targets(c.run)).toContain(a.id + '/skill_lizhua')
})

it('pivots on a native tactical mark', async () => {
  const b = battle({ pivot: ['skill_ruodianbiaoji'] })
  try {
    await b.ready()
    expect((await b.play('pivot')).activePet).toBe(b.c.run.team[1].id)
    expect(b.history.filter(e => e.type === Event.PetSwitch)).toHaveLength(1)
  } finally {
    await b.close()
  }
})

it('pivots on a stat drop supplied by breakthrough after the foe has raised its attack', async () => {
  const b = battle({ pivot: ['skill_yanggong'], breakthrough: ['skill_yanggong'] })
  try {
    await b.ready()
    await b.play(strike)
    expect((await b.play('pivot')).activePet).toBe(b.c.run.team[1].id)
    expect(b.history.some(e => e.type === Event.EffectApply && e.data.effect === 'expedition/gem/breakthrough')).toBe(
      true,
    )
  } finally {
    await b.close()
  }
})

it('does not arm engage on forced replacement, including after restoring the next turn', async () => {
  const b = battle({}, { engage: [strike] }, 50, false, false, true)
  try {
    await b.ready()
    expect((await b.state()).team!.find(m => m.id === b.c.run.lead)?.currentHp).toBe(1)
    await b.play(strike)
    expect((await b.state()).team!.find(m => m.id === b.c.run.lead)?.currentHp).toBe(0)
    expect((await b.choices()).map(action => action.type)).toEqual(['switch-pet', 'surrender'])
    await b.play('switch')
    expect((await b.state()).activePet).toBe(b.c.run.team[1].id)
    await b.restore()
    await b.play(strike)
    expect(b.history.some(e => e.type === Event.EffectApply && e.data.effect === 'expedition/gem/engage')).toBe(false)
    expect(b.history.find(e => e.type === Event.SkillUse)).not.toMatchObject({ data: { user: b.c.run.team[1].id } })
  } finally {
    await b.close()
  }
})

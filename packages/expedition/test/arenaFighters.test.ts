import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, enableOfflineSimulation } from '@arcadia-eternity/battle/engine'
import { createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType as Event } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { expeditionExtension as ext } from '../src/assembly'
import { expeditionBehaviors, expeditionThresholds } from '../src/standard/adaptation'
import { arenaFight, arenaWarmup } from '../src/standard/arenaFighters'
import { program } from '../src/standard/arenaProgram'
import { createArenaRecord } from '../src/standard/arenaRecord'
import { content, data } from './base'

const catalog = createContentCatalog(
  ext.extend(data),
  ext.revision,
  ext.effects(expeditionThresholds(createCatalog)),
  ({ marks }) => ({
    nativeExports: expeditionBehaviors(createEffects({ sdk, marks, id: key => key }), marks),
    actions: ext.actions,
    policies: ext.policies,
  }),
)

async function play(input: ReturnType<typeof arenaFight>, flipped = false) {
  const battle = createHostBattle(catalog, input)
  enableOfflineSimulation(battle)
  const record = createArenaRecord(input, flipped)
  let winner: string | null | undefined
  const transforms: string[] = []
  const casts: string[][] = [[], []]
  const relays: number[] = []
  let damage = 0
  let relay: string | undefined
  let switched = false
  battle.registerListener(m => {
    record.observe(m)
    if (m.type === Event.SkillUse) {
      relay = m.data.baseSkill === 'skill_xiezuojieli' ? m.data.skill : undefined
      const side = input.players.findIndex(p => p.team.some(pet => pet.id === m.data.user))
      casts[side].push(m.data.baseSkill)
    }
    if (m.type === Event.Damage) damage += m.data.hpLoss ?? 0
    if (m.type === Event.Damage && m.data.source === relay) relays.push(m.data.hpLoss ?? 0)
    if (m.type === Event.Transform && m.data.targetType === 'pet') transforms.push(m.data.toBase)
    if (m.type === Event.PetSwitch) switched = true
    if (m.type === Event.BattleEnd) winner = m.data.winner
  })
  try {
    await battle.startBattle()
    if (winner === undefined) throw Error('Missing arena result')
    return {
      transforms,
      casts,
      damage,
      relays,
      switched,
      ...record.result(battle.getState(undefined, true), winner),
    }
  } finally {
    await battle.cleanup()
  }
}

it.each(Object.keys(program))(
  'runs both AI entrants in %s and preserves their identities across a draw of corners',
  async id => {
    const seed = 'sand-arena-' + id + '-0'
    const input = arenaFight(content, id, seed, false)
    const reversed = arenaFight(content, id, seed, true)
    for (const i of [0, 1]) {
      const entry = input.players[i],
        other = reversed.players[1 - i]
      expect(entry.team).toEqual(other.team)
      expect(input.controllers[entry.id]).toBe(reversed.controllers[other.id])
      const slot = i === 0 ? program[id].a : program[id].b
      expect(entry.team[0].species).toBe(slot.species)
      expect(entry.team.map(m => m.name)).toEqual(slot.members ?? [slot.name])
    }
    expect(input.options.opening.pets).toEqual(reversed.options.opening.pets)
    const result = await play(input)
    expect(result.turns).toBeLessThanOrEqual(8)
    for (const casts of result.casts) expect(casts.length).toBeGreaterThan(0)
    if (id === 's1') expect(result.casts[0][0]).toBe('skill_leishentianmingshan')
    if (id === 's2') expect(result.casts[0][0]).toBe('skill_touxiang')
    if (id === 's3') expect(result.rolled).toBe(true)
    if (id === 's5' || id === 's6') expect(result.form).toBe(result.transforms[0])
    if (id === 's5') expect(result.transforms).toEqual(['pet_huanli'])
    if (id === 's6') expect(result.transforms).toEqual(['pet_kukejji'])
  },
)

it.each([false, true])(
  'plays the trainee routine once, then returns to ordinary attacks (flipped: %s)',
  async flipped => {
    const seed = flipped ? 'sand-arena-s7R-0' : 'sand-arena-s7-0'
    const result = await play(arenaFight(content, 's7', seed, flipped), flipped)
    const moves = result.casts[Number(flipped)]
    expect(moves.slice(0, 3)).toEqual(['skill_shengbo', 'skill_leiguangqiu', 'skill_quanlichongzhuang'])
    expect(moves.slice(3)).toEqual(flipped ? ['skill_suike', 'skill_suike'] : ['skill_suike'])
    expect(result.usedShoulder).toBe(true)
    expect(result.props.includes('fifth')).toBe(moves.length >= 5)
  },
)

it('lets an early knockout end the show before the shoulder charge', async () => {
  const result = await play(arenaFight(content, 's7', 'sand-arena-s7-110', false))
  expect(result.casts[0]).toEqual(['skill_shengbo', 'skill_leiguangqiu'])
  expect(result.winner).toBe('red')
  expect(result.usedShoulder).toBeFalsy()
})

it('keeps the extra breakfast with the late starter when corners swap', () => {
  for (const [seed, warm] of [
    ['sand-arena-n3-0', false],
    ['sand-arena-n3-1', true],
  ] as const) {
    expect(arenaWarmup('n3', seed)).toBe(warm)
    expect(arenaWarmup('n1', seed)).toBe(false)
    for (const flipped of [false, true]) {
      const { players } = arenaFight(content, 'n3', seed, flipped)
      expect(players[flipped ? 0 : 1].team[0].evs.hp).toBe(warm ? 32 : 0)
      expect(players[flipped ? 1 : 0].team[0].evs.hp).toBe(0)
    }
  }
})

it('keeps the second twin on the bench until a forced replacement', async () => {
  const results = await Promise.all(
    [0, 1, 2, 3].map(i => play(arenaFight(content, 's13', 'sand-arena-s13-' + i, false))),
  )
  expect(results.some(r => r.props.includes('solo'))).toBe(true)
  expect(results.some(r => r.switched)).toBe(true)
  for (const r of results) expect(r.props.includes('solo')).toBe(r.winner === 'red' && !r.switched)
})

it('voids the eighth turn with both entrants alive, even with the deadline attached to red', async () => {
  const input = arenaFight(content, 'n1', 'arena-stalemate', false)
  for (const p of input.players) p.team[0].skills = ['skill_shouxialiuqing']
  expect(await play(input)).toMatchObject({ winner: 'draw', turns: 8 })
})

it.each([false, true])('makes the two cats follow the roll and three boosts (flipped: %s)', async flipped => {
  const input = arenaFight(content, 's14', '3eb7b15fa09181b2f0e15', flipped)
  const { casts, rolled, props } = await play(input, flipped)
  const singer = Number(flipped)
  expect(input.players[singer].team[0].species).toBe('pet_abao')
  expect(input.players[1 - singer].team[0].species).toBe('pet_acai')
  expect(rolled).toBe(true)
  expect(casts[singer][0]).toBe('skill_zhitouzi')
  expect(casts[singer][1] === 'skill_duiduichengshuang').toBe(props.includes('pair'))
  expect(casts[1 - singer].slice(0, 4)).toEqual([
    'skill_tianhuo',
    'skill_tianhuo',
    'skill_tianhuo',
    'skill_huoliezitai',
  ])
})

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])('brings in Xiuxiu after the chicken falls (flipped %s, joint %s)', async (flipped, simultaneousSwitchSkills) => {
  const input = arenaFight(content, 's15', '6719926afa2950704c4cf', flipped)
  const team = input.players[Number(flipped)].team
  expect(team.map(m => [m.name, m.species])).toEqual([
    ['叮咚鸡', 'pet_zhikejji'],
    ['大狗叫', 'pet_xiuxiu'],
  ])
  const options = { ...input.options, simultaneousSwitchSkills }
  const { switched, casts } = await play({ ...input, options }, flipped)
  expect(switched).toBe(true)
  expect(casts[Number(flipped)].slice(0, 2)).toEqual(['skill_yaoling', 'skill_zhenling'])
  expect(casts[Number(flipped)]).toContain('skill_shengbo')
})

it('counts the second shot separately from the three punches', async () => {
  const { casts, props } = await play(arenaFight(content, 's16', 'showbook-ball-0', false))
  expect(casts[0]).toEqual(['skill_zhunbeidongzuo', 'skill_xiaxiaxiagouquan', 'skill_xiagouquan'])
  expect(casts[1]).toEqual([
    'skill_woyaobianqiang',
    'skill_danhansanfen',
    'skill_yongmengyizhuang',
    'skill_danhansanfen',
  ])
  expect(props).toContain('threePointer')
})

it.each([
  [1, 26, true],
  [0, 24, false],
  [2, 23, false],
] as const)('judges only the first relay in flight %i', async (seed, first, hit) => {
  const { casts, props, relays } = await play(arenaFight(content, 's17', 'showbook-air-' + seed, false))
  expect(casts[1].slice(0, 3)).toEqual(['skill_jiangu', 'skill_taitanzhinu', 'skill_xiezuojieli'])
  expect(relays[0]).toBe(first)
  if (seed === 2) expect(relays[1]).toBe(26)
  expect(props.includes('firstRelay')).toBe(hit)
})

it('tracks a missed old letter separately from the three ordinary deliveries', async () => {
  const result = await play(arenaFight(content, 's18', 'showbook-mail-89', false))
  expect(result.mailMissed).toBe(true)
  expect(result.casts[0].filter(move => move === 'skill_putongxinjian').length).toBeGreaterThanOrEqual(3)
  expect(result.props).toContain('thirdLetter')
})

it('only lets a surviving root transform, then reflect and attack', async () => {
  const early = await play(arenaFight(content, 's19', 'showbook-tree-4', false))
  expect(early).toMatchObject({ turns: 1, winner: 'blue', transforms: [] })
  const comeback = await play(arenaFight(content, 's19', 'showbook-tree-8', false))
  expect(comeback).toMatchObject({ winner: 'red', reflected: true, transforms: ['pet_shugenshizhe'] })
  expect(comeback.casts[0].slice(0, 4)).toEqual([
    'skill_jianqiang',
    'skill_shugenyinghua',
    'skill_jiancifangyu',
    'skill_jianruiciji',
  ])
})

it('calls a draw after four harmless exchanges in either corner', async () => {
  const unison = new Set<boolean>()
  for (let i = 0; i < 12; i++) {
    const seed = 'sand-arena-s20-' + i
    for (const flipped of [false, true]) {
      const result = await play(arenaFight(content, 's20', seed, flipped), flipped)
      expect(result.turns).toBe(4)
      expect(result.damage).toBe(0)
      for (const cat of result.casts)
        expect(cat).toEqual([
          'skill_changmingbuzhi',
          'skill_tianhuo',
          expect.stringMatching(/^skill_(changmingbuzhi|tianhuo)$/),
          'skill_tianhuo',
        ])
      expect(result.winner).toBe('draw')
      const same = result.casts[0][2] === result.casts[1][2]
      expect(result.props.includes('unison')).toBe(same)
      unison.add(same)
    }
  }
  expect(unison.size).toBe(2)
})

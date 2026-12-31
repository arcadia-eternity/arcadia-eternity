import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType as Event, individualValueSpread, trainingStat } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { expeditionThresholds } from '../src/standard/adaptation'
import { combatRelics, relicOpening, relicMark } from '../src/standard/combatRelics'
import { defineSkillGems, gemOpening } from '../src/gems'
import { standardGems } from '../src/standard/gems'
import { standardPartnerGems } from '../src/standard/partnerGems'
import { createMember, depart, identity } from '../src/run/party'
import { enterBattle, journeyBattleInput } from '../src/run/battle'
import { collect, newProfile } from '../src/profile/profile'
import { content, data } from './base'

const gems = defineSkillGems(standardGems(data.marks), standardPartnerGems)
const catalog = createContentCatalog(
  combatRelics.extend(gems.extend(data)),
  'combat-relics',
  combatRelics.effects(gems.effects(expeditionThresholds(createCatalog))),
  ({ marks }) => ({ nativeExports: createEffects({ sdk, marks, id: k => k }) }),
)
function prepare(
  relics: Record<string, number>,
  move: string | string[],
  {
    partners,
    ambush = false,
    gem,
    rage = 50,
  }: { partners?: Record<string, number>; ambush?: boolean; gem?: string; rage?: number } = {},
) {
  const member = (seed: string, skills: string[]) =>
    createMember(content, seed, {
      species: 'pet_laaoye',
      name: '拉奥叶',
      level: 70,
      skills,
      nature: 'Hardy',
      ivs: individualValueSpread(22),
    })
  const first = member('first', Array.isArray(move) ? move : [move])
  first.hp = ambush ? 0.001 : 0.239
  first.partnerGems = partners
  if (gem) first.gems = { [gem]: [first.skills[0]] }
  const next = member('next', ['skill_qili'])
  next.hp = 0.657
  next.emblem = 'mark_emblem_zhiyu'
  const foe = member('enemy', [ambush ? 'skill_paida' : move === 'skill_zhifanghudun' ? move : 'skill_qili'])
  const benefits = content.rewards.benefits({ modifiers: { relics } })
  const player = identity('user')
  const enemy = identity('rival')
  const input = {
    players: [
      { id: player, name: '远征队', team: [first, next] },
      { id: enemy, name: '对手', team: [foe] },
    ],
    controllers: { [enemy]: 'offensive' },
    options: {
      rngSeed: 'combat-relics',
      opening: {
        players: { [player]: { rage } },
        pets: Object.fromEntries(
          [first, next].map(m => [
            m.id,
            { hp: { ratio: m.hp }, marks: [...gemOpening(m), ...relicOpening(m, benefits)] },
          ]),
        ),
      },
    },
  }
  return () => {
    const battle = createHostBattle(catalog, input)
    return { battle, host: new LocalBattleSystem(battle, catalog) }
  }
}

async function turn(host: LocalBattleSystem, action: 'switch-pet' | 'use-skill' = 'use-skill') {
  const pending = await host.waitForPendingDecision()
  const choice = pending.selections[0].find(a => a.type === action)
  if (!choice) throw Error('Missing action ' + action)
  await host.submitAction(choice)
  await host.waitForPendingDecision()
}

it('伊特王徽章只给己方首发一份领域，非伊特首发也能接力给超伊特升级', async () => {
  const starter = {
    family: 'dilan',
    name: '迪兰',
    nature: 'Hardy',
    skills: ['skill_paida'],
    ivs: individualValueSpread(24),
  }
  const profile = collect(content, newProfile('badge'), starter, 'starter')
  const c = depart(content, { profile, attempts: 0, run: null }, 'badge', [starter], {
    budget: 10,
    level: 70,
    stories: ['joseph'],
  })
  const partner = (species: string, skill: string) =>
    createMember(content, species, {
      species,
      name: species,
      level: 70,
      skills: [skill],
      nature: 'Hardy',
      ivs: starter.ivs,
    })
  const psychic = partner('pet_chaoyite', 'skill_chaozhilingyu')
  c.run.team.push(psychic, partner('pet_yite', 'skill_tisu'), partner('pet_shayite', 'skill_shachenjiejie'))
  c.run = content.rewards.grantRelic(c.run, 'yite-king-badge')
  const enemy = partner('pet_laaoye', 'skill_qili')
  const match = { id: 'badge', kind: 'trainer' as const, enemies: [enemy] }
  const input = journeyBattleInput(content, enterBattle(c, match))
  const battle = createHostBattle(catalog, input)
  const host = new LocalBattleSystem(battle, catalog)
  const holders = () =>
    [...battle.playerA.team, ...battle.playerB.team]
      .filter(pet => pet.marks.some(m => m.baseId === 'mark_yitelingyu' && m.isActive))
      .map(pet => pet.id)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    expect(holders()).toEqual([c.run.lead])
    expect(battle.playerA.activePet.stat.critRate).toBe(battle.playerB.activePet.stat.critRate + 10)
    await turn(host, 'switch-pet')
    expect(holders()).toEqual([psychic.id])
    await turn(host)
    expect(battle.playerA.activePet.marks.some(m => m.baseId === 'mark_chaonenglingyu')).toBe(true)
  } finally {
    await host.cleanup()
  }

  c.run.modifiers.tailwind = true
  const doubles = { ...match, enemies: [enemy, partner('pet_luni', 'skill_jiasu')], lineup: [psychic.id, c.run.lead] }
  const friendly = journeyBattleInput(content, enterBattle(c, doubles))
  expect(friendly.options?.opening?.pets?.[psychic.id].marks).toEqual([{ baseId: 'mark_yitelingyu' }])
  expect(friendly.options?.opening?.pets?.[c.run.lead].marks).toEqual([])
  const loaners = { ...match, loaners: [partner('pet_bingyite', 'skill_tisu')] }
  expect(journeyBattleInput(content, enterBattle(c, loaners)).options?.opening).toBeUndefined()
})

it.each([
  ['bare-ring', 1, 8],
  ['bare-ring', 2, 16],
  ['emblem-hammer', 1, 0],
] as const)('applies %s at %i stack(s) to the right team members', async (id, stacks, flatHp) => {
  const { host, battle } = prepare({ [id]: stacks }, 'skill_qili')()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const base = battle.playerB.activePet.stat.maxHp
    expect(battle.playerA.team.map(m => m.stat.maxHp)).toEqual([
      base + flatHp,
      id === 'emblem-hammer' ? Math.floor((base * 115) / 100) : base + flatHp,
    ])
  } finally {
    await host.cleanup()
  }
})

it('adds the ring after emblem scaling and preserves HP ratios through restore and switching', async () => {
  const start = prepare({ 'bare-ring': 1, 'emblem-hammer': 2, stardust: 4 }, 'skill_qili')
  const { host, battle } = start()
  const restored = start().host
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const base = battle.playerB.activePet.stat.maxHp
    expect(battle.playerB.activePet.marks.some(m => m.baseId === relicMark)).toBe(false)
    const starChance = (pet: typeof battle.playerA.activePet) =>
      pet.marks.find(m => m.baseId === relicMark)?.instanceParams?.starChance
    expect(battle.playerA.team.map(starChance)).toEqual([20, 20])
    const maxima = [base + 8, Math.floor((base * 130) / 100) + 8]
    async function check(h: LocalBattleSystem) {
      const team = (await h.getState(undefined, true)).players[0].team!
      expect(team.map(m => m.maxHp)).toEqual(maxima)
      expect(team.map(m => m.currentHp)).toEqual([Math.round(maxima[0] * 0.239), Math.round(maxima[1] * 0.657)])
    }
    await check(host)
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    await restored.restoreRuntimeSnapshot(snapshot)
    await restored.ready()
    await restored.waitForPendingDecision()
    await check(restored)
    await turn(restored, 'switch-pet')
    await check(restored)
  } finally {
    await host.cleanup()
    await restored.cleanup()
  }
})

it.each([
  [0, 50, 10],
  [1, 50, 5],
  [2, 50, 0],
  [0, 51, 11],
  [1, 51, 5],
])('reduces normal switch loss with %i flywheels at %i rage to %i', async (layers, rage, debit) => {
  const { host } = prepare(layers ? { flywheel: layers } : {}, 'skill_qili', { rage })()
  const paid: number[] = []
  const off = host.BattleEvent(m => {
    if (m.type === Event.RageChange && m.data.reason === 'switch') paid.push(m.data.before - m.data.after)
  })
  try {
    await host.ready()
    await turn(host, 'switch-pet')
    expect(paid).toEqual([debit])
  } finally {
    off()
    await host.cleanup()
  }
})

it('does not discount a forced replacement after the lead faints', async () => {
  const { host, battle } = prepare({ flywheel: 2, 'pollen-mark': 1 }, 'skill_qili', { ambush: true })()
  const paid: number[] = []
  const off = host.BattleEvent(m => {
    if (m.type === Event.RageChange && m.data.player === battle.playerA.id && m.data.reason === 'switch') {
      expect(m.data.before).toBeGreaterThan(0)
      paid.push(m.data.after)
      expect(m.data.after).toBe(Math.floor((m.data.before * 4) / 5))
    }
  })
  try {
    await host.ready()
    await turn(host)
    expect(battle.playerA.activePet.isAlive).toBe(false)
    await turn(host, 'switch-pet')
    expect(paid).toHaveLength(1)
    expect(battle.playerA.activePet.marks.find(m => m.baseId === relicMark)?.stack).toBe(1)
  } finally {
    off()
    await host.cleanup()
  }
})

it.each([
  ['shandianshoushu', 150, 187],
  ['xuezhiwaiyi', 100, 125],
] as const)('boosts capped %s shields without compounding their limit on recast', async (move, base, boosted) => {
  const { host, battle } = prepare({ barrier: 1 }, 'skill_' + move)()
  try {
    await host.ready()
    for (let i = 0; i < 2; i++) {
      await turn(host)
      const shield = battle.playerA.activePet.marks.find(mark => mark.baseId === 'mark_' + move)!
      expect(shield.stack).toBe(boosted)
      expect(shield.config.maxStacks).toBe(boosted)
      expect(shield.base.config.maxStacks).toBe(base)
    }
  } finally {
    await host.cleanup()
  }
})

it('allows a stronger shield to replace a partial one after switching to sweet filling', async () => {
  const wrap = 'skill_zongyebaoguo'
  const filling = 'skill_meiweizongzi'
  const { host, battle } = prepare({ barrier: 1 }, [wrap, filling], { rage: 100 })()
  try {
    await host.ready()
    const pet = battle.playerA.activePet
    const values: number[] = []
    for (const move of [wrap, filling, filling, wrap]) {
      const { selections } = await host.waitForPendingDecision()
      const skill = pet.skills.find(s => s.baseId === move)!
      const use = selections[0].find(action => action.type === 'use-skill' && action.skill === skill.id)!
      await host.submitAction(use)
      await host.waitForPendingDecision()
      values.push(pet.marks.find(m => m.baseId === 'mark_zongyebaoguo')!.stack)
    }
    expect(values).toEqual([125, 125, 125, 187])
  } finally {
    await host.cleanup()
  }
})

it('boosts the received native fat shield once without increasing opponent shields', async () => {
  async function shield(count: number) {
    const { battle, host } = prepare(count ? { barrier: count } : {}, 'skill_zhifanghudun')()
    try {
      await host.ready()
      await turn(host)
      const opponent = battle.playerB.activePet
      expect(opponent.marks.find(mark => mark.baseId === 'mark_zhifanghudun')?.stack).toBe(
        Math.floor(opponent.stat.weight),
      )
      expect(battle.playerA.activePet.stat.weight % 1).not.toBe(0)
      const value = battle.playerA.activePet.marks.find(mark => mark.baseId === 'mark_zhifanghudun')!.stack
      expect(value).toBeGreaterThan(0)
      return value
    } finally {
      await host.cleanup()
    }
  }
  expect(await shield(3)).toBe(Math.floor(((await shield(0)) * 175) / 100))
})

it('amplifies native cast healing', async () => {
  for (const move of ['skill_zhiyu']) {
    const { host, battle } = prepare({ 'medical-amp': 3 }, move)()
    const healing: number[] = []
    const off = host.BattleEvent(msg => {
      if (msg.type === Event.Heal && msg.data.target === battle.playerA.activePet.id) healing.push(msg.data.amount)
    })
    try {
      await host.ready()
      await turn(host)
      const loss = battle.playerB.activePet.stat.maxHp - battle.playerB.activePet.currentHp
      const max = battle.playerA.activePet.stat.maxHp
      const source = move === 'skill_zhiyu' ? Math.floor(max / 4) : loss / 10
      expect(source).toBeGreaterThan(1)
      expect(healing).toEqual([Math.floor((source * 160) / 100)])
    } finally {
      off()
      await host.cleanup()
    }
  }
})

it('amplifies medicine but never the recovery from revival', () => {
  const starter = {
    family: 'dilan',
    name: '迪兰',
    nature: 'Hardy',
    skills: ['skill_paida'],
    ivs: individualValueSpread(24),
  }
  const profile = collect(content, newProfile('medicine'), starter, 'starter')
  const c = depart(content, { profile, attempts: 0, run: null }, 'field', [starter], {
    budget: 10,
    level: 20,
    stories: ['joseph'],
  })
  c.run.modifiers.relics = { 'medical-amp': 3 }
  const benefits = content.rewards.benefits(c.run)
  c.run.team[0].hp = 0.1
  const lead = c.run.team[0]
  const species = content.index.getSpecies(lead.species)
  const maxHp = trainingStat('hp', species.baseStats.hp, lead.level, lead.ivs.hp, lead.evs.hp, 1)
  const use = (key: string) => content.rewards.item(key).apply(c, c.run.lead, benefits, content).run.team[0].hp
  expect(use('potion')).toBeCloseTo(0.1 + 32 / maxHp)
  expect(use('potion.large')).toBe(1)
  const fallen = createMember(content, 'fallen', {
    species: 'pet_xiuxiu',
    name: '休休',
    nature: 'Hardy',
    level: 20,
    skills: ['skill_paida'],
    ivs: starter.ivs,
  })
  fallen.hp = 0
  c.run.team.push(fallen)
  expect(content.rewards.item('revive').apply(c, fallen.id, benefits).run.team[1].hp).toBe(0.5)
})

it('applies stardust alone to an eligible skill parameter without changing the underlying chance', async () => {
  const { host, battle } = prepare({ stardust: 4 }, 'skill_shuipao')()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    function check(state: typeof battle) {
      const skill = state.playerA.activePet.skills[0]
      const [chance] = sdk.skillParameters(skill, { role: 'triggerChance' })
      expect(chance.defaultValue).toBe(5)
      expect(state.configSystem.get(chance.address, skill)).toBe(25)
    }
    check(battle)
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    const restored = catalog.restore(JSON.parse(snapshot.payload).battle)
    try {
      check(restored)
    } finally {
      await restored.cleanup()
    }
  } finally {
    await host.cleanup()
  }
})

it('heals only the first voluntary switch across the team', async () => {
  const { host, battle } = prepare({ 'pollen-mark': 1 }, 'skill_qili', { rage: 0 })()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const [first, next] = battle.playerA.team
    const hp = next.currentHp
    await turn(host, 'switch-pet')
    expect(next.currentHp).toBe(hp + Math.floor(next.stat.maxHp * 0.15))
    const before = first.currentHp
    await turn(host, 'switch-pet')
    expect(first.currentHp).toBe(before)
  } finally {
    await host.cleanup()
  }
})

it('revives the first defeated ally and restores reserves exactly once across a snapshot', async () => {
  const start = prepare({ 'eternal-heart': 1, 'undying-flame': 1 }, 'skill_qili', { ambush: true })
  const { host, battle } = start()
  const resumed = start()
  try {
    await host.ready()
    await turn(host)
    const [lead, reserve] = battle.playerA.team
    expect(lead.isAlive).toBe(true)
    expect(lead.currentHp).toBe(Math.floor(lead.stat.maxHp / 2))
    expect(reserve.currentHp).toBe(Math.round(reserve.stat.maxHp * 0.657) + Math.floor(reserve.stat.maxHp * 0.3))
    const reserveHp = reserve.currentHp
    lead.currentHp = 1
    const save = await host.createRuntimeSnapshot()
    await host.cleanup()
    await resumed.host.restoreRuntimeSnapshot(save)
    await resumed.host.ready()
    await resumed.host.waitForPendingDecision()
    await turn(resumed.host)
    const team = (await resumed.host.getState(undefined, true)).players[0].team!
    expect(team[0].currentHp).toBe(0)
    expect(team[1].currentHp).toBe(reserveHp)
  } finally {
    await host.cleanup()
    await resumed.host.cleanup()
  }
})

it('seeds two different stages on entry and relays only positive stages on the first switch', async () => {
  const { host, battle } = prepare({ 'genesis-seed': 1, 'resonance-crystal': 1 }, 'skill_qili')()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const levels = () => [...battle.playerA.activePet.getClearableStatStageMarks()].map(m => m.level)
    expect(levels()).toEqual([1, 1])
    await turn(host, 'switch-pet')
    expect(levels().reduce((a, b) => a + b, 0)).toBe(4)
    await turn(host, 'switch-pet')
    // Stat stages persist on the bench. Neither entry nor relay triggers a second time.
    expect(levels()).toEqual([1, 1])
  } finally {
    await host.cleanup()
  }
})

it.each([undefined, 'efficient'])(
  'discounts the visible cost with %s and refunds only the first status payment',
  async gem => {
    const start = prepare({ 'star-circuit': 1, 'infinite-ring': 1 }, 'skill_zhiyu', { rage: 80, gem })
    const { host, battle } = start()
    const resumed = start().host
    const gains: number[] = []
    const off = host.BattleEvent(m => {
      if (m.type === Event.RageChange && m.data.player === battle.playerA.id && m.data.reason === 'effect')
        gains.push(m.data.after - m.data.before)
    })
    try {
      await host.ready()
      await host.waitForPendingDecision()
      const move = battle.playerA.activePet.skills[0]
      expect(move.rage).toBe(Math.ceil((move.base.rage - (gem ? 5 : 0)) * 0.75))
      expect(move.rage).toBeGreaterThan(0)
      const cost = move.rage
      await turn(host)
      expect(gains).toEqual([cost])
      const snapshot = await host.createRuntimeSnapshot()
      await host.cleanup()
      await resumed.restoreRuntimeSnapshot(snapshot)
      await resumed.ready()
      await resumed.waitForPendingDecision()
      const player = (await resumed.getState(undefined, true)).players[0]
      expect(player.team![0].skills![0].rage).toBe(cost)
      resumed.BattleEvent(m => {
        if (m.type === Event.RageChange && m.data.player === player.id && m.data.reason === 'effect')
          gains.push(m.data.after - m.data.before)
      })
      await turn(resumed)
      expect(gains).toEqual([cost])
    } finally {
      await resumed.cleanup()
      off()
      await host.cleanup()
    }
  },
)

it('wins priority only on the first attack and pays the furnace on a knockout', async () => {
  const { host, battle } = prepare({ 'war-furnace': 1, 'dawn-feather': 1 }, 'skill_paida', { rage: 10 })()
  const order: string[] = []
  const gains: number[] = []
  const off = host.BattleEvent(m => {
    if (m.type === Event.SkillUse) order.push(m.data.user)
    if (m.type === Event.RageChange && m.data.player === battle.playerA.id && m.data.reason === 'effect')
      gains.push(m.data.after - m.data.before)
  })
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const pet = battle.playerA.activePet
    const foe = battle.playerB.activePet
    foe.attributeSystem.updateBaseValue('spe', pet.actualStat.spe + 100)
    expect(foe.actualStat.spe).toBeGreaterThan(pet.actualStat.spe)
    await turn(host)
    expect(order[0]).toBe(pet.id)
    const hp = pet.currentHp
    foe.currentHp = 1
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
    await host.waitForPendingDecision()
    expect(order).toEqual([pet.id, foe.id, foe.id, pet.id])
    expect(foe.isAlive).toBe(false)
    expect(gains).toEqual([25])
    expect(pet.currentHp).toBe(hp + Math.floor(pet.stat.maxHp * 0.15))
  } finally {
    off()
    await host.cleanup()
  }
})

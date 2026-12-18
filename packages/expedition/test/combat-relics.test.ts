import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType as Event, individualValueSpread, trainingStat } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { expeditionThresholds } from '../src/standard/adaptation'
import { combatRelics, relicOpening, relicMark } from '../src/standard/combatRelics'
import { defineSkillGems, gemOpening } from '../src/gems'
import { switchGems } from '../src/standard/switch'
import { shieldGems } from '../src/standard/shields'
import { standardPartnerGems } from '../src/standard/partnerGems'
import { createMember, depart, identity } from '../src/run/party'
import { collect, newProfile } from '../src/profile/profile'
import { content, data } from './base'

const gems = defineSkillGems([...shieldGems, ...switchGems], standardPartnerGems)
const catalog = createContentCatalog(
  combatRelics.extend(gems.extend(data)),
  'combat-relics',
  combatRelics.effects(gems.effects(expeditionThresholds(createCatalog))),
  ({ marks }) => ({ nativeExports: createEffects({ sdk, marks, id: k => k }) }),
)
function prepare(
  relics: Record<string, number>,
  move: string,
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
  const first = member('first', [move])
  first.hp = ambush ? 0.001 : 0.239
  first.partnerGems = partners
  if (gem) first.gems = { [gem]: [move] }
  const next = member('next', ['skill_qili'])
  next.hp = 0.657
  next.emblem = 'mark_emblem_zhiyu'
  const foe = member('enemy', [ambush ? 'skill_paida' : move === 'skill_zhifanghudun' ? move : 'skill_qili'])
  const benefits = content.rewards.benefits({ relics })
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
            { hp: { ratio: m.hp }, marks: [...relicOpening(m, benefits), ...gemOpening(m)] },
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

it('scales only eligible team members, preserving original HP ratios and one binding through native restore', async () => {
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
    const maxima = [Math.floor((base * 115) / 100), Math.floor((base * 130) / 100)]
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

it('never refunds a switch debit already waived by retain', async () => {
  const { host, battle } = prepare({ flywheel: 1 }, 'skill_shixue', { gem: 'retain', rage: 20 })()
  try {
    await host.ready()
    await turn(host)
    const before = battle.playerA.currentRage
    expect(before).toBeLessThan(85)
    await turn(host, 'switch-pet')
    expect(battle.playerA.currentRage).toBe(before + 15)
  } finally {
    await host.cleanup()
  }
})

it('does not discount a forced replacement after the lead faints', async () => {
  const { host, battle } = prepare({ flywheel: 2 }, 'skill_qili', { ambush: true })()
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
  } finally {
    off()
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

it('amplifies a gem shield once even when its skill raises both defenses', async () => {
  const { host, battle } = prepare({ barrier: 2 }, 'skill_shuiliuhuti', { gem: 'ward' })()
  try {
    await host.ready()
    await turn(host)
    const pet = battle.playerA.activePet
    const shield = pet.marks.find(mark => mark.baseId === 'expedition/shield/ward')
    expect(shield?.stack).toBe(Math.floor(Math.floor(pet.stat.maxHp * 0.08) * 1.5))
  } finally {
    await host.cleanup()
  }
})

it('amplifies cast and gem drain healing but excludes end-of-turn renewal', async () => {
  for (const move of ['skill_zhiyu', 'skill_paida']) {
    const { host, battle } = prepare({ 'medical-amp': 3 }, move, { partners: { renewal: 1, drain: 1 } })()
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
      expect(healing).toEqual([Math.floor((source * 160) / 100), Math.floor(max / 20)])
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
  c.run.relics = { 'medical-amp': 3 }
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

import {
  BattlePhase,
  DetermineSelectionsPhase,
  EffectContext,
  EffectTrigger,
  StatTypeWithoutHp,
  executeTurnOperation,
  TurnContext,
  type Battle,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import {
  createPetBattle,
  petBattle,
  restorePetBattle,
  snapshotPetBattle,
  strike,
  waitTurn,
} from './original-pet-battle'

const climax = 'skill_leimingyanpozhan'
const thunder = { species: 'pet_leiyi', skills: [climax], emblem: 'mark_emblem_juexing' }
const fire = { species: 'pet_kaisa', skills: [climax], emblem: 'mark_emblem_yangyan' }
const reserve = { species: 'pet_dilan', skills: ['skill_paida'] }

afterEach(() => vi.restoreAllMocks())

function setup(
  first = thunder,
  other: { species: string; skills: string[]; emblem?: string } = fire,
  format: 'singles' | 'doubles' = 'singles',
) {
  const fixture = petBattle(
    first.species,
    first.skills,
    first.emblem,
    undefined,
    [other, reserve],
    [reserve, reserve],
    { format },
  )
  const { battle, opponent, owner } = fixture
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  owner.currentRage = 100
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  return { ...fixture, rng }
}

function selections(battle: Battle) {
  const side = battle.playerA
  battle.currentPhase = BattlePhase.SelectionPhase
  expect(battle.phaseManager.run(new DetermineSelectionsPhase(battle, side)).success).toBe(true)
  return side.getAvailableSelection()
}

function fuse(battle: Battle) {
  const side = battle.playerA
  const choice = selections(battle).find(s => s.type === 'use-skill' && s.skill === side.activePet.skills[0].id)
  expect(choice).toBeDefined()
  side.selection = choice!
  battle.playerB.selection = { type: 'do-nothing', player: battle.playerB.id }
  executeTurnOperation(new TurnContext(battle), battle)
  expect(side.activePet.base.id).toBe('pet_kaiyi')
  return side.activePet
}

it.each([
  ['雷伊', thunder, fire],
  ['凯萨', fire, thunder],
] as const)('%s 发起合体，满血登场、回怒、双纹章瞬杀，凯伊再次使用必杀不重新合体', (_, first, second) => {
  const { battle, owner, opponent, use } = setup(first, second)
  const [lead, ally, backup] = owner.team
  lead.currentHp = 25
  ally.currentHp = 1
  const joined = fuse(battle)
  expect(opponent.activePet.currentHp).toBeLessThan(10000)
  expect(owner.team.map(p => p.id)).toEqual([joined.id, backup.id])
  expect(joined.fusion?.members).toEqual([lead.id, ally.id])
  expect(joined.element).toBe('ElfKing')
  expect(joined.currentHp).toBe(joined.stat.maxHp)
  expect(joined.skills.map(s => s.baseId)).toEqual([
    'skill_baoyan_100',
    'skill_kaisazhiyan_130',
    'skill_shunleitianxian_160',
    'skill_jiguangren_140',
    climax,
  ])
  expect(joined.marks.map(m => m.baseId)).toEqual(
    expect.arrayContaining(['mark_heti', 'mark_leishenjuexing', 'mark_shunsha']),
  )
  expect(joined.marks.find(m => m.baseId === 'mark_heti')?.duration).toBe(5)
  expect(selections(battle).some(s => s.type === 'switch-pet')).toBe(false)
  const retainedByYandi = first === fire ? 25 : 0
  expect(owner.currentRage).toBe(retainedByYandi + 15 + 5 + 35 + joined.stat.ragePerTurn)
  owner.currentRage = 0
  waitTurn(battle)
  expect(owner.currentRage).toBe(joined.stat.ragePerTurn + 35)
  owner.currentRage = 100
  expect(selections(battle)).toContainEqual(expect.objectContaining({ type: 'use-skill', skill: joined.skills[4].id }))
  const hp = opponent.activePet.currentHp
  const cast = use(climax)
  expect(cast.power).toBe(270)
  expect(opponent.activePet.currentHp).toBeLessThan(hp)
  expect(owner.activePet).toBe(joined)
  expect(joined.marks.find(m => m.baseId === 'mark_heti')?.duration).toBe(4)
})

it('缺少搭档、搭档阵亡和双打都无法发动，选招后重新检查', () => {
  for (const fixture of [setup(thunder, reserve), setup(thunder, fire, 'doubles'), setup()]) {
    const { battle, owner, opponent, use } = fixture
    if (battle.format === 'singles' && owner.team[1].base.id === 'pet_kaisa') {
      expect(selections(battle).some(s => s.type === 'use-skill')).toBe(true)
      owner.team[1].currentHp = 0
      owner.team[1].isAlive = false
    }
    expect(selections(battle).some(s => s.type === 'use-skill')).toBe(false)
    expect(use(climax).available).toBe(false)
    expect(owner.activePet.base.id).toBe('pet_leiyi')
    expect(opponent.activePet.currentHp).toBe(10000)
  }
})

it.each(['pet_dilan', 'pet_leiyi', 'pet_kaisa', 'pet_kaiyi'])('迪兰获得雷鸣炎破斩并处于 %s 形态时不能发动', form => {
  const { battle, owner, opponent, use } = petBattle(reserve.species, [climax], undefined, undefined, [thunder, fire])
  const actor = owner.activePet
  actor.base = battle.lookupSpecies!(form)
  owner.currentRage = 100
  const hp = opponent.activePet.currentHp
  expect(selections(battle).some(s => s.type === 'use-skill')).toBe(false)
  expect(use(climax).available).toBe(false)
  expect(opponent.activePet.currentHp).toBe(hp)
  expect(owner.activePet).toBe(actor)
  expect(owner.team).toHaveLength(3)
})

it('选招后变成凯伊也不能绕过出手前的使用者检查', () => {
  const { battle, owner, opponent, use } = setup()
  expect(selections(battle).some(s => s.type === 'use-skill')).toBe(true)
  owner.activePet.base = battle.lookupSpecies!('pet_kaiyi')
  expect(use(climax).available).toBe(false)
  expect(opponent.activePet.currentHp).toBe(10000)
})

it.each(['expiry', 'defeat'])('合体结束 %s 后原队伍两只都阵亡，后备可补位', reason => {
  const { battle, owner, opponent } = setup()
  const original = [...owner.team]
  const joined = fuse(battle)
  if (reason === 'expiry') {
    for (let i = 0; i < 4; i++) waitTurn(battle)
    expect(joined.marks.find(m => m.baseId === 'mark_heti')?.duration).toBe(1)
    waitTurn(battle)
  } else {
    strike(battle, opponent.activePet, joined, joined.currentHp)
  }
  expect(owner.team.map(p => p.id)).toEqual(original.map(p => p.id))
  for (const p of original.slice(0, 2)) {
    expect(p.frozenBy).toBeUndefined()
    expect(p.currentHp).toBe(0)
    expect(p.isAlive).toBe(false)
  }
  expect(owner.getAvailableSwitch().map(s => s.pet)).toEqual([original[2].id])
})

it('仅有单方纹章时无瞬杀，爆炎半血以下额外增加20个百分点暴击率', () => {
  const { battle, use } = setup(thunder, { species: fire.species, skills: fire.skills })
  const joined = fuse(battle)
  expect(joined.marks.some(m => m.baseId === 'mark_shunsha')).toBe(false)
  joined.currentHp = Math.ceil(joined.stat.maxHp / 2)
  expect(use('skill_baoyan_100').critRate).toBe(27)
  joined.currentHp--
  expect(use('skill_baoyan_100').critRate).toBe(47)
})

it('双纹章瞬杀只在攻击命中时按5%判定', () => {
  const { battle, opponent, use, rng } = setup()
  fuse(battle)
  rng.mockReturnValue(0.05)
  use('skill_jiguangren_140')
  expect(opponent.activePet.isAlive).toBe(true)
  rng.mockReturnValue(0.049)
  use('skill_jiguangren_140', undefined, false)
  expect(opponent.activePet.isAlive).toBe(true)
  use('skill_jiguangren_140')
  expect(opponent.activePet.isAlive).toBe(false)
})

it('凯萨之炎无视特防强化，极光刃消强，瞬雷天闪有25%概率麻痹', () => {
  const { battle, opponent, use, rng } = setup()
  fuse(battle)
  const target = opponent.activePet
  const damage = () => {
    const before = target.currentHp
    use('skill_kaisazhiyan_130')
    return before - target.currentHp
  }
  const original = damage()
  const spd = target.stat.spd
  addStatStage(
    new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, target.skills[0]),
    target,
    StatTypeWithoutHp.spd,
    4,
  )
  expect(target.stat.spd).toBeGreaterThan(spd)
  expect(damage()).toBe(original)
  use('skill_jiguangren_140')
  expect(target.stat.spd).toBe(spd)
  rng.mockReturnValue(0.25)
  use('skill_shunleitianxian_160')
  expect(target.marks.some(m => m.baseId === 'mark_mabi')).toBe(false)
  rng.mockReturnValue(0.249)
  use('skill_shunleitianxian_160')
  expect(target.marks.some(m => m.baseId === 'mark_mabi')).toBe(true)
})

it('合体快照恢复后雷神觉醒按原期限消失，合体到期无后备可出战', async () => {
  const { battle, owner, opponent } = createPetBattle(thunder.species, thunder.skills, thunder.emblem, undefined, [
    fire,
  ])
  owner.currentRage = 100
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  let saved: unknown
  try {
    await battle.waitForInputReady()
    for (const side of [owner, opponent]) {
      const move = battle.getAvailableSelection(side.id).find(s => s.type === 'use-skill')
      expect(battle.setSelection(move!)).toBe(true)
    }
    await battle.waitForInputReady()
    expect(owner.activePet.base.id).toBe('pet_kaiyi')
    saved = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const copy = restorePetBattle(saved)
  try {
    const side = copy.playerA
    const joined = side.activePet
    expect(joined.marks.find(m => m.baseId === 'mark_leishenjuexing')?.duration).toBe(2)
    waitTurn(copy)
    waitTurn(copy)
    expect(joined.marks.some(m => m.baseId === 'mark_leishenjuexing')).toBe(false)
    expect(joined.marks.find(m => m.baseId === 'mark_heti')?.duration).toBe(3)
    for (let i = 0; i < 3; i++) waitTurn(copy)
    expect(side.team.map(p => [p.base.id, p.currentHp])).toEqual([
      ['pet_leiyi', 0],
      ['pet_kaisa', 0],
    ])
    expect(side.getAvailableSwitch()).toEqual([])
  } finally {
    await copy.cleanup()
  }
})

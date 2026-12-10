import {
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { officialMark, petBattle } from './original-pet-battle'

const shadow = 'pet_huanyiyouming'
const blade = 'skill_yingzhiren'
const harvest = 'skill_huanyingshouge'
const chain = 'skill_youmingliansha'
const reserve = { species: 'pet_dilan', skills: ['skill_paida'] }
afterEach(() => vi.restoreAllMocks())

function swap(battle: Battle, player: Player, index: number, voluntary = true) {
  const context = new SwitchPetContext(voluntary ? new TurnContext(battle) : battle, player, player.team[index]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(context)).success).toBe(true)
}

function durable(player: Player) {
  player.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  player.activePet.currentHp = 10000
}

it('幽爪只对满体力目标连击 幽冥连杀按对方战败数增加连击', () => {
  const { battle, opponent, use } = petBattle(
    shadow,
    ['skill_youzhua', chain],
    undefined,
    undefined,
    [],
    [reserve, reserve, reserve],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  durable(opponent)
  expect(use('skill_youzhua').multihitResult).toBe(2)
  expect(use('skill_youzhua').multihitResult).toBe(1)
  expect(use(chain).multihitResult).toBe(1)
  opponent.team[1]!.isAlive = false
  opponent.team[2]!.isAlive = false
  expect(use(chain).multihitResult).toBe(3)
})

it('影刃只在持有者主动退场再回场后增加本招连击', () => {
  const { battle, owner, opponent, use } = petBattle(shadow, [blade, chain], undefined, undefined, [reserve])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  durable(opponent)
  expect(use(blade).multihitResult).toBe(1)
  swap(battle, owner, 1, false)
  swap(battle, owner, 0)
  expect(use(blade).multihitResult).toBe(1)
  swap(battle, owner, 1)
  swap(battle, owner, 0)
  expect(use(blade).multihitResult).toBe(2)
  expect(use(chain).multihitResult).toBe(1)
})

it('幻影抵挡下一整次非必杀攻击 幽魂在实际承受必杀后回怒', () => {
  const climax = 'skill_huanyinganyesha'
  const enemyClimax = 'skill_rongyanbaolie'
  const { battle, owner, opponent, use } = petBattle(
    shadow,
    [climax],
    undefined,
    undefined,
    [],
    [{ species: 'pet_safu', skills: [enemyClimax, 'skill_lieyanqunxi'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  durable(owner)
  durable(opponent)
  use(climax)
  const hasPhantom = () => owner.activePet.marks.some(mark => mark.isActive && mark.baseId === 'mark_huanying')
  expect(hasPhantom()).toBe(true)
  owner.currentRage = 0
  const hit = use(enemyClimax, opponent).damageSummary!
  expect(hit.totalHpLoss).toBeGreaterThan(0)
  expect(owner.currentRage).toBe(20 + Math.floor((hit.totalHpLoss * 49) / 10000))
  expect(hasPhantom()).toBe(true)
  const blocked = use('skill_lieyanqunxi', opponent).damageSummary!
  expect(blocked.hits.length).toBeGreaterThan(1)
  expect(blocked.totalHpLoss).toBe(0)
  expect(hasPhantom()).toBe(false)
  expect(use('skill_lieyanqunxi', opponent).damageSummary!.totalHpLoss).toBeGreaterThan(0)
})

it('幻影收割仅在本招击倒时累积威力 每次40点且上限120', () => {
  const { battle, owner, opponent, use } = petBattle(
    shadow,
    [harvest, 'skill_huanyinglizhua'],
    undefined,
    undefined,
    [],
    Array.from({ length: 6 }, () => reserve),
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  opponent.activePet.currentHp = 1
  use('skill_huanyinglizhua')
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_huanyingshouge')).toBe(false)
  for (let index = 1; index < 6; index++) {
    swap(battle, opponent, index, false)
    opponent.activePet.currentHp = 1
    expect(use(harvest).power).toBe(80 + Math.min(index - 1, 3) * 40)
  }
})

it('瞬步杀在排序时只选择一个分支 命中时执行速度强化', () => {
  const { battle, owner, opponent } = petBattle(shadow, ['skill_shunbusha'])
  durable(opponent)
  const pet = owner.activePet
  const skill = pet.skills[0]!
  const rng = vi.spyOn(battle, 'random')
  function cast(roll: number, hit: boolean) {
    owner.currentRage = owner.maxRage
    const use = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)
    rng.mockReturnValue(roll)
    battle.applyEffects(use, EffectTrigger.BeforeSort)
    use.hitOverrides.push({ willHit: hit, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    return use
  }
  const speed = pet.actualStat.spe
  expect(cast(0.8, true).priority).toBe(1)
  expect(pet.actualStat.spe).toBe(speed)
  expect(cast(0.2, false).priority).toBe(0)
  expect(pet.actualStat.spe).toBe(speed)
  expect(cast(0.2, true).priority).toBe(0)
  expect(pet.actualStat.spe).toBeGreaterThan(speed)
})

it('汲怒幽鸣命中后双方怒气相同 幽灵在换场结算后恢复十点', () => {
  const { battle, owner, opponent, use } = petBattle(shadow, ['skill_jinuyouming'], 'mark_emblem_youling', undefined, [
    reserve,
  ])
  durable(opponent)
  opponent.currentRage = 37
  use('skill_jinuyouming')
  expect(owner.currentRage).toBe(opponent.currentRage)
  for (const initial of [0, 25, 100]) {
    swap(battle, owner, 1)
    owner.currentRage = initial
    swap(battle, owner, 0)
    expect(owner.currentRage).toBe(Math.floor(initial * 0.8) + 10)
  }
})

it('冥炎与漆黑施加正确强化和环境 十字斩和旋翼钻修改本次出招判定', () => {
  const { battle, owner, opponent, use } = petBattle(shadow, [
    'skill_mingyan',
    'skill_qihei',
    'skill_shizizhan',
    'skill_xuanyizuan',
  ])
  durable(opponent)
  use('skill_mingyan')
  expect(owner.activePet.marks.some(mark => mark.isActive && mark.baseId === 'stat_stage_atk_up')).toBe(true)
  use('skill_qihei')
  expect(battle.marks.some(mark => mark.isActive && mark.baseId === 'mark_global_yemu')).toBe(true)
  const ordinary = use('skill_xuanyizuan', owner, null)
  expect(ordinary.ignoreStageStrategy).toBe('positive')
  expect(ordinary.hitResult).toBe(true)
  expect(use('skill_shizizhan').critRate).toBe(ordinary.critRate + 35)
})

it('隐蝠爪解除自身不良并施加50点流血 汲血撕咬按实际扣血的四分之一回复', () => {
  const { battle, owner, opponent, use } = petBattle(shadow, ['skill_yinfuzhua', 'skill_jixuesiyao'])
  durable(opponent)
  const pet = owner.activePet
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0]!)
  addMark(new AddMarkContext(setup, pet, officialMark('mark_zhongdu'), 1))
  use('skill_yinfuzhua')
  expect(pet.marks.some(mark => mark.isActive && mark.baseId === 'mark_zhongdu')).toBe(false)
  expect(opponent.activePet.marks.find(mark => mark.baseId === 'mark_liuxie')?.stack).toBe(50)
  pet.currentHp = 1
  const cast = use('skill_jixuesiyao')
  expect(pet.currentHp).toBe(1 + Math.floor(cast.damageSummary!.totalHpLoss / 4))
})

it('幻影利爪每只战败对手固定增加30点伤害 逆转乾坤解除自身弱化', () => {
  const team = Array.from({ length: 6 }, () => ({ species: 'pet_dilan', skills: ['skill_xuruo'] }))
  const { battle, opponent, owner, use } = petBattle(
    shadow,
    ['skill_huanyinglizhua', 'skill_nizhuanqiankun'],
    undefined,
    undefined,
    [],
    team,
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  durable(opponent)
  const claw = () => use('skill_huanyinglizhua').damageSummary!.totalHpLoss
  const withoutBonus = claw()
  for (let i = 1; i <= 5; i++) {
    opponent.team[i]!.isAlive = false
    expect(claw()).toBe(withoutBonus + 30 * i)
  }
  use('skill_xuruo', opponent)
  const weakened = () =>
    owner.activePet.marks.filter(
      mark => mark.isActive && ['stat_stage_def_down', 'stat_stage_spd_down'].includes(mark.baseId),
    )
  expect(weakened()).toHaveLength(2)
  use('skill_nizhuanqiankun')
  expect(weakened()).toHaveLength(0)
})

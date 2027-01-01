import { DamageType } from '@arcadia-eternity/const'
import {
  BattleMessageType,
  DamageContext,
  dealDamage,
  EffectTrigger,
  UseSkillContext,
  executeTurnOperation,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import {
  createPetBattle,
  petBattle,
  restorePetBattle,
  snapshotPetBattle,
  strike,
  waitTurn,
} from './original-pet-battle'

const pursuit = 'skill_chengshengzhuiji'
const impact = 'skill_chaonengchongji'
const bind = 'skill_kongjianshufu'
const guard = 'skill_jingshenganrao_jianshang'

it('快照保留异能和自勉 换下后停止积累且不沿用旧回合伤害', async () => {
  const { battle, owner, opponent, use } = createPetBattle(
    'pet_chaoyite',
    ['skill_zhuangji', impact],
    undefined,
    undefined,
    [{ species: 'pet_yite', skills: ['skill_zhuangji'] }],
  )
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  let checkpoint: unknown
  try {
    await battle.waitForInputReady()
    vi.spyOn(battle, 'random').mockReturnValue(0.6)
    const hp = opponent.activePet.currentHp
    for (const player of [owner, opponent]) {
      const attack = battle.getAvailableSelection(player.id).find(option => option.type === 'use-skill')
      expect(battle.setSelection(attack!)).toBe(true)
    }
    await battle.waitForInputReady()
    expect(hp - opponent.activePet.currentHp).toBeGreaterThan(0)
    expect(hp - opponent.activePet.currentHp).toBeLessThan(150)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  try {
    vi.spyOn(restored, 'random').mockReturnValue(0.6)
    const { playerA, playerB } = restored
    const swap = (index: number) => {
      const change = new SwitchPetContext(new TurnContext(restored), playerA, playerA.team[index]!)
      expect(restored.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
    }
    playerB.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
    playerB.activePet.currentHp = playerB.activePet.stat.maxHp
    expect(use(impact, playerA).crit).toBe(true)
    swap(1)
    waitTurn(restored)
    swap(0)
    expect(strike(restored, playerA.activePet, playerB.activePet, 100).hpLoss).toBe(105)
    expect(use(impact, playerA).crit).toBe(false)
  } finally {
    await restored.cleanup()
  }
})

it.each([149, 150, 151])('上回合结算伤害 %i 点且溢出，严格区分自勉与胜势', damage => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_chaoyite',
    [pursuit, impact, bind],
    undefined,
    undefined,
    [],
    Array.from({ length: 2 }, () => ({ species: 'pet_dilan', skills: ['skill_paida'] })),
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.6)
  opponent.activePet.currentHp = 50
  const skill = owner.activePet.skills.find(s => s.baseId === bind)!
  const cast = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, skill.target, skill)
  const hit = new DamageContext(cast, skill, opponent.activePet, damage, DamageType.Special)
  dealDamage(hit)
  expect(hit.result).toMatchObject({ hpLoss: 50, dealtDamage: damage })
  cast.damageSummary = { hits: [hit.result!], totalHpLoss: hit.result!.hpLoss }
  battle.applyEffects(cast, EffectTrigger.SkillUseEnd)
  const change = new SwitchPetContext(new TurnContext(battle), opponent, opponent.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  waitTurn(battle)
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(damage > 150 ? 155 : 105)
  expect(use(impact).crit).toBe(damage < 150)
})

it('异能在场每回合附伤增加5点，最多25点，超能纹章额外提高超能伤害', () => {
  const { battle, owner, opponent } = petBattle('pet_chaoyite', [bind], 'mark_emblem_chaoneng')
  for (const bonus of [0, 5, 10, 15, 20, 25, 25]) {
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
    expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(105 + bonus)
    waitTurn(battle)
  }
})

it.each([
  [true, 0.499, 0],
  [true, 0.5, 25],
  [false, 0.499, 25],
] as const)('空间束缚先手=%s 随机值=%s 消耗%i怒气', (first, roll, cost) => {
  const { battle, owner, opponent } = petBattle('pet_chaoyite', [bind])
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  owner.activePet.attributeSystem.updateBaseValue('spe', first ? 999 : 1)
  const costs: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse && message.data.baseSkill === bind) costs.push(message.data.rage)
  })
  for (const player of [owner, opponent]) {
    const skill = player.activePet.skills[0]!
    player.currentRage = player.maxRage
    player.selection = { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
  }
  executeTurnOperation(new TurnContext(battle), battle)
  expect(costs).toEqual([cost])
})

it('精神干扰仅命中当回合减伤，神奇空间复用异空间环境', () => {
  const { battle, owner, opponent, use } = petBattle('pet_chaoyite', [guard, 'skill_shenqikongjian'])
  const incoming = () => strike(battle, opponent.activePet, owner.activePet, 100).hpLoss
  use(guard, owner, false)
  expect(incoming()).toBe(100)
  use(guard)
  expect(incoming()).toBe(50)
  waitTurn(battle)
  expect(incoming()).toBe(100)
  use('skill_shenqikongjian')
  expect(battle.marks.some(mark => mark.isActive && mark.baseId === 'mark_global_yikongjian')).toBe(true)
})

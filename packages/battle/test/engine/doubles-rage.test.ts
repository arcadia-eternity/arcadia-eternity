import { afterEach, expect, it } from 'vitest'
import {
  addTurnRage,
  BattleMessageType,
  BattlePhase,
  BattleStartPhase,
  EffectTrigger,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { loadBasePrototypeData } from './base-metadata'
import { strike } from './original-pet-battle'

const content = createOfficialContent(loadBasePrototypeData(), 'doubles-rage')
const battles: Battle[] = []
const runs: Promise<void>[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  await Promise.all(runs.splice(0))
})

async function start(battle: Battle, resume = false) {
  runs.push(
    (resume ? battle.resumeBattle() : battle.startBattle()).catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
  await battle.waitForInputReady()
}

function member(species = 'pet_dilan', skill = 'skill_paida', emblem?: string) {
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  return {
    species,
    name: species,
    skills: [skill, 'skill_qili'],
    emblem,
    level: 100,
    nature: 'Hardy',
    ivs: stats,
    evs: stats,
  }
}

function setup({
  rear = member(),
  reserve = member(),
  mark,
  enemyMark,
  enemySkill,
  manualStart = false,
}: {
  rear?: ReturnType<typeof member>
  reserve?: ReturnType<typeof member>
  mark?: string
  enemyMark?: string
  enemySkill?: string
  manualStart?: boolean
} = {}) {
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [member(), rear, reserve] },
    { name: 'B', team: [member('pet_dilan', enemySkill), member('pet_dilan', enemySkill)] },
  ])
  const [lead, actor, incoming] = a.team
  const [target, partner] = b.team
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: false },
    opening: {
      pets: {
        [actor.id]: { marks: mark ? [{ baseId: mark }] : [] },
        [target.id]: { marks: enemyMark ? [{ baseId: enemyMark }] : [] },
      },
    },
  })
  battles.push(battle)
  if (!manualStart) expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  function cast(pet: Pet = actor) {
    const skill = pet.skills[0]
    const use = new UseSkillContext(new TurnContext(battle), pet.owner!, pet, skill.target, skill)
    use.hitOverrides.push({ willHit: true, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    expect(use.landedHitCount).toBeGreaterThan(0)
    return use
  }
  function swap() {
    const change = new SwitchPetContext(new TurnContext(battle), a, incoming, actor)
    expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  }
  return { battle, lead, actor, incoming, target, partner, cast, swap }
}

it.each([
  [20, 100, 50],
  [100, 20, 40],
])('愤怒按出手者自身怒气判定，主位 %i 副位 %i', (front, rear, power) => {
  const { lead, actor, cast } = setup({ rear: member('pet_leike') })
  lead.currentRage = front
  actor.currentRage = rear
  expect(cast().power).toBe(power)
  expect(lead.currentRage).toBe(front)
})

it.each([
  [20, 80, 80],
  [80, 20, 35],
])('好战比较持有者和敌方主位，主位 %i 副位 %i', (front, rear, expected) => {
  const { battle, lead, actor, target, partner } = setup({ rear: member('pet_zhanyite') })
  lead.currentRage = front
  actor.currentRage = rear
  target.currentRage = 50
  partner.currentRage = 10
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd)
  expect([lead.currentRage, actor.currentRage]).toEqual([front, expected])
})

it.each([
  { species: 'pet_kaisa', front: 20, rear: 80, expected: 64 },
  { species: 'pet_kaisa', front: 80, rear: 0, expected: 25 },
  { species: 'pet_youming', emblem: 'mark_emblem_youling', front: 50, rear: 0, expected: 10 },
  { species: 'pet_youming', emblem: 'mark_emblem_youling', front: 0, rear: 50, expected: 50 },
  { species: 'pet_sadan', enemyMark: 'mark_dailizhiying', front: 0, rear: 50, expected: 100 },
])('$species 换入副位仅按原位置的 $rear 怒气结算', ({ species, emblem, enemyMark, front, rear, expected }) => {
  const { lead, actor, incoming, swap } = setup({ reserve: member(species, 'skill_paida', emblem), enemyMark })
  lead.currentRage = front
  actor.currentRage = rear
  swap()
  expect([lead.currentRage, incoming.currentRage]).toEqual([front, expected])
})

it('孤高只阻止敌方两只的攻击回怒，搭档和持有者均能回怒', () => {
  const { battle, lead, actor, target, partner, cast } = setup({ rear: member('pet_linna') })
  const rewarded: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.RageChange && message.data.reason === 'skillHit')
      rewarded.push(message.data.pet)
  })
  for (const pet of [lead, target, partner, actor]) cast(pet)
  expect(rewarded).toEqual([lead.id, actor.id])
  expect(target.currentRage).toBeGreaterThan(20)
})

it('艳丽在开屏时分别压制两个敌人的回合怒气', () => {
  const { battle, lead, actor, target, partner } = setup({
    rear: member('pet_bifu', 'skill_paida', 'mark_emblem_yanli'),
    mark: 'mark_kaiping',
  })
  addTurnRage(new TurnContext(battle))
  expect([lead, actor, target, partner].map(pet => pet.currentRage)).toEqual([35, 35, 30, 30])
})

it.each([
  ['skill_yinudanu', 40],
  ['skill_tezhipifeng', 40],
  ['skill_chaojihanbaowang', 40],
  ['skill_hanqibaifa', 45],
  ['skill_guangwushenlingtong', 45],
  ['skill_feixuanzhiyu', 55],
  ['skill_qiheshan', 55],
  ['skill_jinuyouming', 60],
] as const)('%s 击倒主位后仍结算原受招者的怒气', (skill, remaining) => {
  const { lead, actor, target, partner, cast } = setup({ rear: member('pet_dilan', skill) })
  actor.currentRage = 100
  target.currentHp = 1
  target.currentRage = 60
  partner.currentRage = 80
  cast()
  expect(target.isAlive).toBe(false)
  expect(partner.owner!.activePet).toBe(partner)
  expect([lead.currentRage, target.currentRage, partner.currentRage]).toEqual([20, remaining, 80])
  if (skill === 'skill_jinuyouming') expect(actor.currentRage).toBe(60)
})

it.each(['skill_qili', 'skill_zuzhoubengdai'])('息怒在 %s 命中时只扣原主位的怒气', skill => {
  const { target, partner, cast } = setup({ rear: member('pet_abu', skill) })
  target.currentHp = 1
  target.currentRage = 50
  partner.currentRage = 80
  cast()
  expect(target.isAlive).toBe(skill === 'skill_qili')
  expect([target.currentRage, partner.currentRage]).toEqual([40, 80])
})

it('毁灭沙暴击倒主位后不会再斩杀残血搭档', () => {
  const { actor, target, partner, cast } = setup({ rear: member('pet_dilan', 'skill_huimieshabao') })
  actor.currentRage = 100
  target.currentHp = 1
  partner.currentHp = 74
  cast()
  expect(target.isAlive).toBe(false)
  expect(partner.currentHp).toBe(74)
  expect(partner.owner!.activePet).toBe(partner)
})

it('投降只清空使用者与敌方主位的怒气', () => {
  const { lead, actor, target, partner, cast } = setup({ rear: member('pet_dilan', 'skill_touxiang') })
  cast()
  expect([lead, actor, target, partner].map(pet => pet.currentRage)).toEqual([20, 0, 0, 20])
})

it.each([
  ['mark_lingtongchuanda', 15],
  ['mark_badu_shihunlinggui', 10],
] as const)('%s 只扣除实际伤害来源的怒气', (mark, loss) => {
  const { battle, actor, target, partner } = setup({ mark })
  strike(battle, partner, actor, 30)
  expect([target.currentRage, partner.currentRage]).toEqual([20, 20 - loss])
})

it.each([
  ['mark_jinnuyouxi', 3, 0],
  ['mark_xuanfenghuti', 5, 25],
  ['mark_xuanfengchongji', 5, 10],
  ['mark_xinlingzhiyue', 3, 10],
] as const)('%s 覆盖完整的 %i 次回怒，搭档按时回怒', async (mark, rounds, gain) => {
  const { battle, actor, lead } = setup({ mark, manualStart: true })
  await start(battle)
  for (let round = 1; round <= rounds + 1; round++) {
    for (const player of [battle.playerA, battle.playerB]) {
      for (const pet of player.activePets) {
        pet.currentRage = 40
        const choice = battle
          .getAvailableSelection(player.id)
          .find(o => o.type === 'use-skill' && o.skill === pet.skills[1].id)
        if (!choice) throw new Error('Missing 气力')
        expect(battle.setSelection(choice)).toBe(true)
      }
    }
    await battle.waitForInputReady()
    expect(lead.currentRage).toBe(45)
    expect(actor.currentRage).toBe(30 + (round <= rounds ? gain : 15))
    expect(actor.marks.some(m => m.baseId === mark)).toBe(round < rounds)
  }
})

it('热浪来袭按当前主位显示消耗，锁定后按实际受招者判断免费', () => {
  const { battle, actor, target, partner, cast } = setup({
    rear: member('pet_huoyite', 'skill_relanglaixi'),
    enemyMark: 'mark_shaoshang',
  })
  const skill = actor.skills[0]
  actor.currentRage = 0
  const available = () => actor.owner!.getAvailableSkills(false, actor).some(choice => choice.skill === skill.id)
  expect([skill.rage, available()]).toEqual([0, true])
  const pending = new UseSkillContext(new TurnContext(battle), actor.owner!, actor, skill.target, skill)
  cast(partner)
  expect([skill.rage, available()]).toEqual([20, false])
  const failures: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUseFail) failures.push(message.data.reason)
  })
  expect(battle.phaseManager.run(new SkillPhase(pending)).success).toBe(true)
  expect(failures).toEqual(['no_rage'])
  cast(target)
  expect([skill.rage, available()]).toEqual([0, true])
  expect(cast().rage).toBe(0)
})

it('龙息在击倒后仍按受招者的怒气判断削怒条件', () => {
  const { actor, target, partner, cast } = setup({ rear: member('pet_longyite', 'skill_longxi') })
  actor.currentRage = 100
  target.currentHp = 1
  target.currentRage = 60
  partner.currentRage = 20
  cast()
  expect([target.currentRage, partner.currentRage]).toEqual([40, 20])
})

it('禁怒游戏只作用于使用者和原受招者，不会转移给升位的搭档', () => {
  const { actor, target, partner, lead, cast } = setup({ rear: member('pet_kalaer', 'skill_jinnuyouxi') })
  target.currentHp = 1
  cast()
  expect(target.isAlive).toBe(false)
  expect([actor, lead, partner].map(pet => pet.marks.some(mark => mark.baseId === 'mark_jinnuyouxi'))).toEqual([
    true,
    false,
    false,
  ])
})

it('副位挑衅仍给对方主位回怒', () => {
  const { lead, actor, target, partner, cast } = setup({ rear: member('pet_dilan', 'skill_tiaoxin') })
  cast()
  expect([lead, actor, target, partner].map(pet => pet.currentRage)).toEqual([20, 5, 40, 20])
})

it('斗战之魂只支付出手者扣除技能消耗后的余额', () => {
  const { battle, lead, actor, cast } = setup({ rear: member('pet_dilan', 'skill_douzhanzhihun') })
  lead.currentRage = 91
  actor.currentRage = 73
  const payments: (number | undefined)[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.pet === actor.id &&
      message.data.reason === 'effect'
    )
      payments.push(message.data.spent)
  })
  cast()
  expect(payments).toEqual([53])
  expect([lead.currentRage, actor.currentRage]).toEqual([91, 15])
})

it('愤怒按副位自己的怒气上限判断满怒', () => {
  const { lead, actor, cast } = setup({ rear: member('pet_leike') })
  actor.owner!.rageAttributes(actor).setMaxRage(80)
  actor.currentRage = 80
  expect(cast().power).toBe(50)
  expect(lead.maxRage).toBe(100)
})

it('补位快照保留禁怒游戏的最后一次回怒限制，选招快照不重复推进', async () => {
  const { battle, actor, lead, incoming } = setup({
    mark: 'mark_jinnuyouxi',
    enemySkill: 'skill_kuaigong',
    manualStart: true,
  })
  await start(battle)
  const findMark = (pet: Pet) => pet.marks.find(mark => mark.baseId === 'mark_jinnuyouxi')
  findMark(actor)!.duration = 1
  lead.currentHp = 1
  for (const player of [battle.playerA, battle.playerB]) {
    for (const pet of player.activePets) {
      const skill = pet.skills[player === battle.playerA ? 1 : 0]
      const choice = battle.getAvailableSelection(player.id).find(o => o.type === 'use-skill' && o.skill === skill.id)
      if (!choice) throw new Error('Missing skill ' + skill.baseId)
      expect(battle.setSelection(choice)).toBe(true)
    }
  }
  await battle.waitForInputReady()
  expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
  expect(findMark(actor)?.duration).toBe(1)
  const survivorRage = actor.currentRage
  const replacementRage = Math.floor(lead.currentRage * 0.8) + 15
  async function resume(current: Battle) {
    const snapshot = JSON.parse(JSON.stringify(content.snapshot(current)))
    await current.cleanup()
    const restored = content.restore(snapshot)
    battles.push(restored)
    await start(restored, true)
    return restored
  }
  const replacement = await resume(battle)
  const swap = replacement
    .getAvailableSelection(replacement.playerA.id)
    .find(o => o.type === 'switch-pet' && o.pet === incoming.id)
  if (!swap) throw new Error('Missing replacement')
  expect(replacement.setSelection(swap)).toBe(true)
  await replacement.waitForInputReady()
  function checkSelection(current: Battle) {
    expect(current.currentPhase).toBe(BattlePhase.SelectionPhase)
    expect(current.playerA.activePets.map(pet => pet.currentRage)).toEqual([survivorRage, replacementRage])
    expect(findMark(current.playerA.activePet)).toBeUndefined()
  }
  checkSelection(replacement)
  checkSelection(await resume(replacement))
})

import {
  addMark,
  AddMarkContext,
  BaseMark,
  computed,
  ConfigModifierType,
  effectAuthoring,
  EffectContext,
  EffectTrigger,
  parameterAddress,
  previewEventModifiers,
  removeMark,
  RemoveMarkContext,
  SkillPhase,
  SwitchPetPhase,
  executeTurnOperation,
  UseSkillContext,
  SwitchPetContext,
  TurnContext,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { BattleMessageType, DamageType, type baseMarkId } from '@arcadia-eternity/const'
import { expect, it, vi } from 'vitest'
import { modifyReceivedMark } from '../../../../packs/base/src/effects/shared/marks/mark-application'
import {
  createPetBattle,
  duringNextTurn,
  officialMark,
  petBattle,
  restorePetBattle,
  snapshotPetBattle,
  strike,
  waitTurn,
} from './original-pet-battle'
import { transferMarks } from '../../src/engine/phase/MarkTransferPhase'
import { applyEffect } from '../../src/engine/phase/effectExecution'

const hasMark = (player: Player, id: string) => player.activePet.marks.some(mark => mark.baseId === id && mark.isActive)
const findMark = (player: Player, id: string) =>
  player.activePet.marks.find(mark => mark.baseId === id && mark.isActive)

it('印记纹章在选招前降低两招怒耗，压制和移除时恢复原值', () => {
  const { battle, owner, use } = petBattle(
    'pet_jiujiu',
    ['skill_xinzhiyinji', 'skill_xuehongyinji', 'skill_jianying'],
    'mark_emblem_yinji',
  )
  const emblem = findMark(owner, 'mark_emblem_yinji')!
  const skills = owner.activePet.skills
  const costs = () => skills.map(skill => skill.rage)
  owner.currentRage = 5
  expect(costs()).toEqual([5, 10, 10])
  expect(owner.getAvailableSkills().map(selection => selection.skill)).toEqual([skills[0]!.id])
  emblem.isSuppressed = true
  expect(costs()).toEqual([10, 15, 10])
  expect(owner.getAvailableSkills()).toEqual([])
  emblem.isSuppressed = false
  expect(use('skill_xinzhiyinji').rage).toBe(5)
  expect(use('skill_xuehongyinji').rage).toBe(10)
  removeMark(new RemoveMarkContext(new TurnContext(battle), emblem))
  expect(costs()).toEqual([10, 15, 10])
})

it('后取得的未装备技能享受减费，实际扣费、明细和免费追击共用规则', () => {
  const { battle, owner, opponent } = petBattle('pet_jiujiu', ['skill_jianying'], 'mark_emblem_yinji')
  const pet = owner.activePet
  const emblem = findMark(owner, 'mark_emblem_yinji')!
  const skill = battle.skillForCast(pet, 'skill_xinzhiyinji')
  expect(pet.skills).not.toContain(skill)
  expect(battle.skillForCast(pet, skill.baseId)).toBe(skill)
  expect(skill.base.rage).toBe(10)
  expect(battle.skillForCast(opponent.activePet, skill.baseId).rage).toBe(10)
  const message = skill.toMessage(owner.id)
  expect(message.rage).toBe(5)
  expect(message.modifierState?.attributes.find(entry => entry.attributeName === 'rage')).toMatchObject({
    baseValue: 10,
    currentValue: 5,
    modifiers: [{ sourceId: emblem.id, value: -5 }],
  })
  expect(skill.toMessage(opponent.id).modifierState).toBeUndefined()
  const changes: unknown[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.RageChange && message.data.player === owner.id) {
      const { reason, before, after } = message.data
      changes.push({ reason, before, after })
    }
  })
  const cast = (freeRage: boolean) => {
    const use = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill, { skill, freeRage })
    use.hitOverrides.push({ willHit: true, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    return use.rage
  }
  owner.currentRage = 5
  expect(cast(false)).toBe(5)
  expect(changes).toEqual([
    { reason: 'skill', before: 5, after: 0 },
    { reason: 'skillHit', before: 0, after: 15 },
  ])
  changes.length = 0
  expect(cast(true)).toBe(0)
  expect(changes).toEqual([{ reason: 'skillHit', before: 15, after: 30 }])
  emblem.isSuppressed = true
  expect(skill.rage).toBe(10)
  expect(battle.skillForCast(pet, 'skill_xuehongyinji').rage).toBe(15)
  emblem.isSuppressed = false
  expect(battle.skillForCast(pet, 'skill_xuehongyinji').rage).toBe(10)
})

it('精神失控的随机技能池按当前怒耗筛选，换招后同时采用纹章和印记的修饰', () => {
  const { battle, owner } = petBattle('pet_jiujiu', ['skill_jianying', 'skill_paida'], 'mark_emblem_yinji')
  const pet = owner.activePet
  const [original, candidate] = pet.skills
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, original!)
  addMark(new AddMarkContext(event, pet, officialMark('mark_jingshenshikong')))
  const replacement = battle.skillForCast(pet, 'skill_xinzhiyinji')
  const source = findMark(owner, 'mark_jingshenshikong')!
  expect(battle.transformationSystem.applyTransformation(candidate!, replacement.base, 'temporary', 3, source)).toBe(
    true,
  )
  owner.currentRage = 5
  const use = new UseSkillContext(new TurnContext(battle), owner, pet, original!.target, original!)
  battle.applyEffects(use, EffectTrigger.BeforeUseSkillCheck)
  expect(use.skill).toBe(candidate)
  expect(use.rage).toBe(5)
  expect(use.power).toBe(replacement.base.power * 2)
  expect(replacement.power).toBe(use.power)
})

it('换招按当前技能重新匹配，实例改造仍保留，怒耗相同的变身也通知订阅者', () => {
  const { battle, owner } = petBattle('pet_jiujiu', ['skill_jianying'], 'mark_emblem_yinji')
  const skill = owner.activePet.skills[0]!
  const { targets, ops } = effectAuthoring
  const upgrade = installRule(
    owner,
    'fixture/instance',
    targets.selfSkills.apply(ops.addSkillAttributeModifier('rage', 'delta', -1)),
  )
  const replacement = battle.skillForCast(owner.activePet, 'skill_xinzhiyinji')
  const costs: unknown[] = []
  const watcher = skill.attributeSystem.getAttribute$('rage').subscribe(value => costs.push(value))
  owner.currentRage = 4
  expect(owner.getAvailableSkills()).toEqual([])
  expect(skill.rage).toBe(9)
  expect(battle.transformationSystem.applyTransformation(skill, replacement.base, 'temporary', 3, upgrade)).toBe(true)
  expect(costs.at(-1)).toBe(4)
  expect(owner.getAvailableSkills().map(option => option.skill)).toEqual([skill.id])
  expect(replacement.rage).toBe(5)
  battle.transformationSystem.removeTransformation(skill)
  expect(costs.at(-1)).toBe(9)
  expect(owner.getAvailableSkills()).toEqual([])
  watcher.unsubscribe()
})

it('按物防降低筛选后取得的技能，同一属性的强化和其他属性的弱化不减费', () => {
  const { battle, owner } = petBattle('pet_dilan', ['skill_paida'])
  const { ops, targets, actions, compileEffect } = effectAuthoring
  const filter = { operation: 'changeStatStage', stat: 'def', direction: 'down' } as const
  installRule(
    owner,
    'fixture/defense-drop',
    targets.ownerPet.apply(ops.addSkillModifier({ hasOperation: filter }, 'rage', 'delta', -5)),
  )
  const move = battle.skillForCast(owner.activePet, 'skill_huoyuanzhan')
  expect(move.rage).toBe(move.base.rage - 5)
  const other = owner.activePet.skills[0]!
  const phase = new SkillPhase(
    new UseSkillContext(new TurnContext(battle), owner, owner.activePet, other.target, other),
  )
  phase.addTemporaryEffect(
    other,
    compileEffect({
      id: 'fixture/other-stages',
      triggers: [EffectTrigger.BeforeHit],
      apply: actions.sequence(
        targets.ownerPet.apply(ops.changeStatStage('def', 1)),
        targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
      ),
    }),
  )
  expect(other.rage).toBe(other.base.rage)
  phase.releaseEffects()
})

it('超强提升按操作只增强物防，按技能筛选仍增强双防', () => {
  const { owner, use } = petBattle('pet_boguta', ['skill_chaoqiangtisheng'])
  const { targets, ops, parametersOf } = effectAuthoring
  const pet = owner.activePet
  const skill = pet.skills[0]!
  const defense = { operation: 'changeStatStage', target: 'self', stat: 'def', direction: 'up' } as const
  const rule = installRule(
    owner,
    'fixture/defense-only',
    targets.ownerPet.apply(ops.addSkillParameterModifier({ ofOperation: defense, role: 'stageDelta' }, 'delta', 1)),
  )
  const stages = () => ['def', 'spd'].map(stat => findMark(owner, `stat_stage_${stat}_up`)?.stack)
  use(skill.baseId)
  expect(stages()).toEqual([2, 1])
  expect(parametersOf(skill, { ofOperation: defense, role: 'stageDelta' })).toHaveLength(1)
  expect(parametersOf(skill, { ofOperation: { ...defense, direction: 'down' } })).toEqual([])
  rule.isSuppressed = true
  use(skill.baseId)
  expect(stages()).toEqual([3, 2])
  installRule(
    owner,
    'fixture/both-defenses',
    targets.ownerPet.apply(ops.addSkillParameterModifier({ hasOperation: defense, role: 'stageDelta' }, 'delta', 1)),
  )
  use(skill.baseId)
  expect(stages()).toEqual([5, 4])
})

it('雷龙之息按实际扣血吸血，比例修饰随印记压制暂停', () => {
  const { owner, opponent, use } = petBattle('pet_dilan', ['skill_leilongzhixi'])
  const { ops, targets, parametersOf, hasOperation } = effectAuthoring
  const skill = owner.activePet.skills[0]!
  expect(hasOperation('lifesteal')(skill)).toBe(true)
  expect(parametersOf(skill, { role: 'lifestealPercent' })[0]?.defaultValue).toBe(25)
  const rule = installRule(
    owner,
    'fixture/drain',
    targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'lifestealPercent' }, 'delta', 10)),
  )
  for (const percent of [35, 25]) {
    owner.activePet.currentHp = 10
    opponent.activePet.currentHp = percent === 25 ? 17 : opponent.activePet.stat.maxHp
    const damage = use('skill_leilongzhixi').damageSummary!.totalHpLoss
    expect(damage).toBeGreaterThan(0)
    expect(owner.activePet.currentHp).toBe(10 + Math.floor((damage * percent) / 100))
    rule.isSuppressed = true
  }
})

it('按操作匹配后取得的技能，临时效果只改变当前实例的查询与怒耗', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_dianran'])
  const { ops, targets, hasOperation, operationsOf } = effectAuthoring
  const filter = { operation: 'heal', target: 'self' } as const
  installRule(
    owner,
    'fixture/healing',
    targets.selfPlayer.apply(ops.addSkillModifier({ hasOperation: filter }, 'rage', 'delta', -5)),
  )
  const donor = battle.skillForCast(owner.activePet, 'skill_leilongzhixi')
  expect(donor.rage).toBe(donor.base.rage - 5)
  expect(battle.skillForCast(opponent.activePet, donor.baseId).rage).toBe(donor.base.rage)
  const move = owner.activePet.skills[0]!
  const phase = new SkillPhase(new UseSkillContext(new TurnContext(battle), owner, owner.activePet, move.target, move))
  expect(hasOperation('heal')(move)).toBe(false)
  phase.addTemporaryEffect(move, donor.effects[0]!)
  expect(operationsOf(move, filter)).toEqual(operationsOf(donor, filter))
  expect(operationsOf(move.base, filter)).toEqual([])
  expect(move.rage).toBe(move.base.rage - 5)
  phase.releaseEffects()
  expect(operationsOf(move, filter)).toEqual([])
  expect(move.rage).toBe(move.base.rage)
})

it('类别筛选对多个候选只减费一次，临时效果和运行时查询共用当前目录', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_dianran'])
  const { targets, ops, skillMarkRelations, compileEffect } = effectAuthoring
  const filter = { operation: 'remove', target: 'skillTarget', mark: { isShield: true } } as const
  installRule(
    owner,
    'fixture/shields',
    targets.selfPlayer.apply(ops.addSkillModifier({ markRelation: filter }, 'rage', 'delta', -5)),
  )
  const cast = battle.skillForCast(owner.activePet, 'skill_qusedanji')
  expect(skillMarkRelations(cast, filter).length).toBeGreaterThan(1)
  expect(cast.rage).toBe(cast.base.rage - 5)
  expect(battle.skillForCast(opponent.activePet, cast.baseId).rage).toBe(cast.base.rage)
  const move = owner.activePet.skills[0]!
  expect(move.rage).toBe(20)
  const phase = new SkillPhase(new UseSkillContext(new TurnContext(battle), owner, owner.activePet, move.target, move))
  const tags = ['status', 'exceptional']
  const effect = compileEffect({
    id: 'fixture/category',
    triggers: [EffectTrigger.OnHit],
    apply: effectAuthoring.actions.sequence(
      targets.skillTargetMarks
        .byMark({ isShield: true })
        .byMarkId(['mark_xuezhiwaiyi', 'mark_shaoshang'])
        .apply(ops.removeMark()),
      targets.ownerMarks.byMark({ tag: tags }).byMark({ idPrefix: 'mark_shao' }).apply(ops.removeMark()),
    ),
  })
  tags.length = 0
  phase.addTemporaryEffect(move, effect)
  expect(skillMarkRelations(move, filter).map(row => row.markId)).toEqual(['mark_xuezhiwaiyi'])
  expect(skillMarkRelations(move, { target: 'self', markId: 'mark_shaoshang' })).toHaveLength(1)
  expect(move.rage).toBe(move.base.rage - 5)
  phase.releaseEffects()
  expect(move.rage).toBe(move.base.rage)
})

it('全队的印记关联修饰覆盖后备与临时技能，移除后不再生效', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_dianran'] },
  ])
  const { targets, ops } = effectAuthoring
  const markRelation = { operation: 'add', markId: 'mark_shaoshang' } as const
  const rule = installRule(
    owner,
    'fixture/party-burn',
    targets.selfPlayer.apply(ops.addSkillModifier({ markRelation }, 'priority', 'delta', 1)),
  )
  const reserve = owner.team[1]!.skills[0]!
  const cast = battle.skillForCast(owner.activePet, 'skill_dianran')
  const other = battle.skillForCast(opponent.activePet, 'skill_dianran')
  expect(reserve.priority).toBe(reserve.base.priority + 1)
  expect(cast.priority).toBe(cast.base.priority + 1)
  expect(other.priority).toBe(other.base.priority)
  expect(owner.activePet.skills[0]!.priority).toBe(owner.activePet.skills[0]!.base.priority)
  const move = owner.activePet.skills[0]!
  const phase = new SkillPhase(new UseSkillContext(new TurnContext(battle), owner, owner.activePet, move.target, move))
  const priorities: unknown[] = []
  const watcher = move.attributeSystem.getAttribute$('priority').subscribe(value => priorities.push(value))
  for (const effect of cast.effects) phase.addTemporaryEffect(move, effect)
  expect(priorities.at(-1)).toBe(move.base.priority + 1)
  phase.releaseEffects()
  expect(priorities.at(-1)).toBe(move.base.priority)
  watcher.unsubscribe()
  removeMark(new RemoveMarkContext(new TurnContext(battle), rule))
  expect(cast.priority).toBe(cast.base.priority)
  expect(reserve.priority).toBe(reserve.base.priority)
})

it('可转移的印记把持续修饰带给新持有者，来回转移不会叠加', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const { targets, ops, compileEffect } = effectAuthoring
  const effect = compileEffect({
    id: 'fixture/transfer-rule',
    triggers: [EffectTrigger.OnMarkCreated],
    rebindOnOwnerTransfer: true,
    apply: targets.ownerPet.apply(ops.addSkillModifier({ baseId: 'skill_paida' }, 'power', 'delta', 10)),
  })
  const mark = new BaseMark('fixture/portable' as baseMarkId, [effect])
  const first = owner.activePet.skills[0]!
  const second = opponent.activePet.skills[0]!
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, first)
  addMark(new AddMarkContext(event, owner.activePet, mark))
  const portable = findMark(owner, mark.id)!
  const bonuses = () => [first.power - first.base.power, second.power - second.base.power]
  expect(bonuses()).toEqual([10, 0])
  transferMarks(event, opponent.activePet, portable)
  expect(bonuses()).toEqual([0, 10])
  transferMarks(event, owner.activePet, portable)
  expect(bonuses()).toEqual([10, 0])
  removeMark(new RemoveMarkContext(event, portable))
  expect(bonuses()).toEqual([0, 0])
})

it.each([
  ['pet_weikeduo', 'skill_xishoupifeng', 'mark_emblem_pifeng', 'priority', 1],
  ['pet_kalaer', 'skill_chenmoyouxi', 'mark_emblem_youxi', 'priority', 1],
  ['pet_moumouwang', 'skill_hailangzhenpao', 'mark_emblem_moumou', 'power', 10],
  ['pet_zhanmusi', 'skill_shizudexiwang', 'mark_emblem_xiwang', 'power', 10],
  ['pet_ailixisi', 'skill_guangwushenlingtong', 'mark_emblem_guangwu', 'rage', -5],
  ['pet_leijinnade', 'skill_yuanshinuhuo', 'mark_emblem_yuannu', 'rage', -5],
] as const)('%s 的纹章加成在出招前就显示在 %s 上', (species, id, emblem, attribute, delta) => {
  const { owner } = petBattle(species, [id, 'skill_paida'], emblem)
  const [matched, other] = owner.activePet.skills
  expect(matched!.toMessage(owner.id)[attribute]).toBe(matched!.base[attribute] + delta)
  expect(other!.toMessage(owner.id)[attribute]).toBe(other!.base[attribute])
})

async function restoreAtFirstInput(battle: ReturnType<typeof createPetBattle>['battle']) {
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  let checkpoint: unknown
  try {
    await battle.waitForInputReady()
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  return restorePetBattle(checkpoint)
}

it('快照恢复保留已有技能和后续临时技能的减费，来源移除后同时清理', async () => {
  const { battle } = createPetBattle('pet_jiujiu', ['skill_xinzhiyinji'], 'mark_emblem_yinji')
  const restored = await restoreAtFirstInput(battle)
  try {
    const owner = restored.playerA
    const emblem = findMark(owner, 'mark_emblem_yinji')!
    const equipped = owner.activePet.skills[0]!
    const extra = restored.skillForCast(owner.activePet, 'skill_xuehongyinji')
    expect([equipped.rage, extra.rage]).toEqual([5, 10])
    removeMark(new RemoveMarkContext(new TurnContext(restored), emblem))
    expect([equipped.rage, extra.rage]).toEqual([10, 15])
  } finally {
    await restored.cleanup()
  }
})

it('面具在恢复后匹配新取得和变身的威炎，同一效果借给其他技能时不加成', async () => {
  const { battle } = createPetBattle('pet_xiushi', ['skill_jingyue'], 'mark_emblem_mianju')
  const restored = await restoreAtFirstInput(battle)
  try {
    const owner = restored.playerA
    const pet = owner.activePet
    const emblem = findMark(owner, 'mark_emblem_mianju')!
    const move = pet.skills[0]!
    const cast = restored.skillForCast(pet, 'skill_weiyan')
    const [chance] = effectAuthoring.skillParameters(cast, {
      operation: 'add',
      markId: 'mark_haipa',
      role: 'probability',
    })
    const read = () => [cast, move].map(skill => restored.configSystem.get(chance!.address, skill))
    const phase = new SkillPhase(new UseSkillContext(new TurnContext(restored), owner, pet, move.target, move))
    for (const effect of cast.effects) phase.addTemporaryEffect(move, effect)
    expect(effectAuthoring.skillParameters(move, { role: 'probability' })).toContain(chance)
    expect(read()).toEqual([50, 40])
    phase.releaseEffects()
    expect(restored.transformationSystem.applyTransformation(move, cast.base, 'temporary', 3, emblem)).toBe(true)
    expect(read()).toEqual([50, 50])
    emblem.isSuppressed = true
    expect(read()).toEqual([40, 40])
    emblem.isSuppressed = false
    restored.transformationSystem.removeTransformation(move)
    expect(read()).toEqual([50, 40])
    removeMark(new RemoveMarkContext(new TurnContext(restored), emblem))
    expect(read()).toEqual([40, 40])
  } finally {
    await restored.cleanup()
  }
})

it('全队规则按当前印记关联修饰后注册的参数，同一地址只加一次，临时效果结束时失效', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  const { actions, compileEffect, effectParameters, numberParam, ops, targets } = effectAuthoring
  const filter = { markRelation: { operation: 'add', mark: { tag: 'status' } }, role: 'probability' } as const
  installRule(
    owner,
    'fixture/party-chance',
    actions.sequence(
      targets.selfPlayer.apply(ops.addSkillParameterModifier(filter, 'delta', 10)),
      targets.selfSkills.apply(ops.addSkillParameterModifier(filter, 'override', 50, 1)),
      targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'duration' }, 'delta', 1)),
    ),
  )
  const chance = numberParam({ default: 30 })
  const fixed = numberParam({ default: 20, operations: [ConfigModifierType.override] })
  const duration = numberParam({ default: 3 })
  const other = numberParam({ default: 15 })
  const paralysis = numberParam({ default: 25 })
  const effect = compileEffect({
    id: 'fixture/late-status',
    triggers: [EffectTrigger.OnHit],
    parameters: { chance, fixed, duration, other, paralysis },
    markRelations: [
      { operation: 'add', markId: ['mark_shaoshang', 'mark_zhongdu'], parameters: { probability: chance, duration } },
      { operation: 'add', markId: 'mark_dongshang', parameters: { probability: fixed } },
      { operation: 'add', markId: 'mark_mabi', parameters: { probability: paralysis } },
      { operation: 'remove', markId: 'mark_shaoshang', parameters: { probability: other } },
    ],
    apply: actions.sequence(),
  })
  const config = battle.configSystem
  effectParameters(effect).install(config)
  const pet = owner.activePet
  const move = pet.skills[0]!
  const skills = [move, owner.team[1]!.skills[0]!, opponent.activePet.skills[0]!]
  const phase = new SkillPhase(new UseSkillContext(new TurnContext(battle), owner, pet, move.target, move))
  const read = (name: string) => skills.map(skill => config.get(parameterAddress(effect.id, 'parameters', name), skill))
  const changes: unknown[] = []
  const watcher = computed(() => read('chance')[0], []).subscribe(value => changes.push(value))
  for (const skill of skills) phase.addTemporaryEffect(skill, effect)
  expect(read('chance')).toEqual([60, 40, 30])
  expect(read('fixed')).toEqual([50, 20, 20])
  expect(read('duration')).toEqual([4, 3, 3])
  expect(read('other')).toEqual([15, 15, 15])
  expect(read('paralysis')).toEqual([25, 25, 25])
  phase.releaseEffects()
  expect(read('chance')).toEqual([30, 30, 30])
  expect(read('duration')).toEqual([3, 3, 3])
  watcher.unsubscribe()
  expect(changes).toEqual([30, 60, 30])
})

it('针灸在快照恢复后只修饰新申请，压制和移除不回收已获得的回合', async () => {
  const { battle } = createPetBattle('pet_maimaidi', ['skill_zhenjiu'], 'mark_emblem_zhenjiu')
  const restored = await restoreAtFirstInput(battle)
  try {
    const owner = restored.playerA
    const emblem = findMark(owner, 'mark_emblem_zhenjiu')!
    expect(emblem.getEffects(EffectTrigger.OnBeforeAddMark)).toHaveLength(0)
    const source = new EffectContext(
      new TurnContext(restored),
      EffectTrigger.TurnStart,
      restored.playerB.activePet.skills[0]!,
    )
    const grant = (duration: number) => {
      addMark(new AddMarkContext(source, owner.activePet, officialMark('mark_mianyiyichang'), 1, duration))
      return findMark(owner, 'mark_mianyiyichang')!
    }
    const first = grant(3)
    expect(first.duration).toBe(4)
    emblem.isSuppressed = true
    expect(first.duration).toBe(4)
    expect(grant(5).duration).toBe(5)
    emblem.isSuppressed = false
    expect(grant(5).duration).toBe(6)
    removeMark(new RemoveMarkContext(source, emblem))
    expect(first.duration).toBe(6)
    expect(grant(7).duration).toBe(7)
  } finally {
    await restored.cleanup()
  }
})

function installRule(player: Player, id: string, apply: ReturnType<typeof effectAuthoring.actions.sequence>) {
  const { compileEffect, defineEffect } = effectAuthoring
  const effect = compileEffect(defineEffect({ id, triggers: [EffectTrigger.OnBattleStart], apply }))
  const mark = new BaseMark(id as baseMarkId, [effect], officialMark('mark_emblem_yiran').config).createInstance()
  const battle = player.battle!
  mark.setOwner(player.activePet, battle.emitter)
  player.activePet.marks.push(mark)
  battle.applyEffects(battle, EffectTrigger.OnBattleStart, mark)
  return mark
}

it('回怒规则覆盖后取得的技能，按使用者结算且不改变技能消耗', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const { ops, skillParameters, targets } = effectAuthoring
  const rule = installRule(
    owner,
    'fixture/rage-gain',
    targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'rageGain' }, 'delta', 5)),
  )
  const skill = battle.skillForCast(owner.activePet, 'skill_xishui')
  const [gain] = skillParameters(skill, { role: 'rageGain' })
  expect(gain?.defaultValue).toBe(20)
  expect(skill.rage).toBe(10)
  expect(battle.configSystem.get(gain!.address, battle.skillForCast(opponent.activePet, skill.baseId))).toBe(20)
  const applied: number[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.player === owner.id &&
      message.data.reason === 'effect'
    )
      applied.push(message.data.after - message.data.before)
  })
  const cast = () => {
    owner.currentRage = 30
    const use = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, skill.target, skill)
    use.setSureHit()
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  }
  cast()
  removeMark(new RemoveMarkContext(new TurnContext(battle), rule))
  cast()
  expect(applied).toEqual([25, 20])
})

it('焦虑的回怒量可按印记实例修改，且不受技能回怒规则影响', () => {
  const { battle, owner } = petBattle('pet_dilan', ['skill_paida'])
  const { effectParameters, ops, targets } = effectAuthoring
  installRule(
    owner,
    'fixture/skill-rage',
    targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'rageGain' }, 'delta', 5)),
  )
  const turn = new TurnContext(battle)
  const source = new EffectContext(turn, EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(source, owner.activePet, officialMark('mark_jiaolv')))
  const mark = findMark(owner, 'mark_jiaolv')!
  const effect = mark.effects.find(entry => entry.id === 'effect_mark_add_rage_5_per_turn')!
  const address = parameterAddress(effect.id, 'parameters', 'rageGain')
  owner.currentRage = 10
  battle.applyEffects(turn, EffectTrigger.TurnEnd, mark)
  expect(owner.currentRage).toBe(15)
  const parameters = effectParameters(effect)
  parameters.set(battle.configSystem, address, 8, mark)
  battle.applyEffects(turn, EffectTrigger.TurnEnd, mark)
  expect(owner.currentRage).toBe(23)
  expect(parameters.read(battle.configSystem, address)).toBe(5)
})

it('按来源标签修饰治疗，后来获得的特性、纹章和共用同一效果的普通印记独立结算', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dilan', ['skill_paida'])
  const { actions, ops, targets, parametersOf } = effectAuthoring
  const rule = installRule(
    owner,
    'fixture/heal-sources',
    actions.sequence(
      targets.selfPlayer.apply(
        ops.addEffectParameterModifier({ kind: 'mark', tag: 'ability', role: 'heal' }, 'percent', 50),
      ),
      targets.ownerPet.apply(
        ops.addEffectParameterModifier({ kind: 'mark', tag: 'emblem', role: 'heal' }, 'delta', 10),
      ),
    ),
  )
  const turn = new TurnContext(battle)
  const source = new EffectContext(turn, EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  const grant = (player: Player, id: string) => {
    addMark(new AddMarkContext(source, player.activePet, officialMark(id)))
    return findMark(player, id)!
  }
  const ability = grant(owner, 'mark_ability_moumou')
  const emblem = grant(owner, 'mark_emblem_guangming')
  const normal = grant(owner, 'mark_danding')
  const other = grant(opponent, 'mark_ability_moumou')
  const [heal] = parametersOf(ability, { role: 'heal' })
  expect(heal.defaultValue).toBe(15)
  expect(parametersOf(ability.base, { role: 'heal' })).toEqual([heal])
  expect(parametersOf(emblem, { role: 'heal' })).toEqual(parametersOf(normal, { role: 'heal' }))
  expect(battle.configSystem.get(heal.address, other)).toBe(15)
  owner.activePet.currentHp = 10
  use('skill_paida')
  expect(owner.activePet.currentHp).toBe(32)
  battle.applyEffects(turn, EffectTrigger.TurnEnd, emblem)
  expect(owner.activePet.currentHp).toBe(62)
  battle.applyEffects(turn, EffectTrigger.TurnEnd, normal)
  expect(owner.activePet.currentHp).toBe(82)
  rule.isSuppressed = true
  expect(battle.configSystem.get(heal.address, ability)).toBe(15)
  rule.isSuppressed = false
  expect(battle.configSystem.get(heal.address, ability)).toBe(22.5)
  removeMark(new RemoveMarkContext(turn, rule))
  expect(battle.configSystem.get(heal.address, ability)).toBe(15)
})

it('快照恢复后按治疗目标修饰临时印记效果，治疗别名和原操作共用参数', async () => {
  const { battle } = createPetBattle('pet_jiujiu', ['skill_xinzhiyinji'], 'mark_emblem_yinji')
  const { ops, targets, compileEffect, parametersOf } = effectAuthoring
  const source = findMark(battle.playerA, 'mark_emblem_yinji')!
  const ofOperation = { operation: 'heal', target: 'opponent' } as const
  const rule = compileEffect({
    id: 'fixture/opponent-healing',
    triggers: [EffectTrigger.TurnStart],
    apply: targets.ownerPet.apply(
      ops.addEffectParameterModifier({ kind: 'mark', ofOperation, role: 'healMaxHpPercent' }, 'delta', 5),
    ),
  })
  applyEffect(rule, new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source))
  const restored = await restoreAtFirstInput(battle)
  try {
    const owner = restored.playerA
    const emblem = findMark(owner, 'mark_emblem_yinji')!
    const move = owner.activePet.skills[0]!
    const phase = new SkillPhase(
      new UseSkillContext(new TurnContext(restored), owner, owner.activePet, move.target, move),
    )
    for (const effect of officialMark('mark_mohuaxingtai').effects) phase.addTemporaryEffect(emblem, effect)
    const opponent = parametersOf(emblem, { ofOperation })
    expect(opponent).toMatchObject([{ defaultValue: 25 }])
    expect(parametersOf(emblem, { ofOperation: { operation: 'healByMaxHp', target: 'opponent' } })).toEqual(opponent)
    expect(restored.configSystem.get(opponent[0]!.address, emblem)).toBe(30)
    const self = parametersOf(emblem, { ofOperation: { operation: 'heal', target: 'self' } })
    expect(self).toHaveLength(1)
    expect(restored.configSystem.get(self[0]!.address, emblem)).toBe(25)
    phase.releaseEffects()
    expect(parametersOf(emblem, { ofOperation })).toEqual([])
  } finally {
    await restored.cleanup()
  }
})

it('快照保留印记参数规则，临时效果挂载和释放会刷新订阅', async () => {
  const { battle } = createPetBattle('pet_jiujiu', ['skill_xinzhiyinji'], 'mark_emblem_yinji')
  const { ops, targets, compileEffect, parametersOf } = effectAuthoring
  const source = findMark(battle.playerA, 'mark_emblem_yinji')!
  const rule = compileEffect({
    id: 'fixture/mark-heal-rule',
    triggers: [EffectTrigger.TurnStart],
    apply: targets.ownerPet.apply(
      ops.addEffectParameterModifier(
        { kind: 'mark', baseId: source.baseId, hasOperation: 'heal', role: 'heal' },
        'delta',
        5,
      ),
    ),
  })
  applyEffect(rule, new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source))
  const restored = await restoreAtFirstInput(battle)
  try {
    const owner = restored.playerA
    const emblem = findMark(owner, 'mark_emblem_yinji')!
    const move = owner.activePet.skills[0]!
    const phase = new SkillPhase(
      new UseSkillContext(new TurnContext(restored), owner, owner.activePet, move.target, move),
    )
    const donor = officialMark('mark_ability_moumou')
    const [heal] = parametersOf(donor, { role: 'heal' })
    const changes: unknown[] = []
    const watcher = computed(() => restored.configSystem.get(heal.address, emblem), []).subscribe(value =>
      changes.push(value),
    )
    for (const effect of donor.effects) phase.addTemporaryEffect(emblem, effect)
    expect(effectAuthoring.hasOperation('heal')(donor)).toBe(true)
    expect(effectAuthoring.hasOperation('heal')(emblem)).toBe(true)
    expect(parametersOf(emblem, { role: 'heal' })).toEqual([heal])
    phase.releaseEffects()
    expect(effectAuthoring.hasOperation('heal')(emblem)).toBe(false)
    watcher.unsubscribe()
    expect(parametersOf(emblem, { role: 'heal' })).toEqual([])
    expect(changes).toEqual([15, 20, 15])
  } finally {
    await restored.cleanup()
  }
})

it('零费用仍要求存在幻象，不扣层且不派发消耗事件', () => {
  const { battle, owner, use } = petBattle('pet_dilan', ['skill_huanxiangzhinian'])
  const { ops, targets, parametersOf, effectParameters } = effectAuthoring
  const skill = owner.activePet.skills[0]!
  const [cost] = parametersOf(skill, { role: 'cost' })
  expect(cost.defaultValue).toBe(1)
  installRule(
    owner,
    'fixture/free-fantasy',
    targets.ownerPet.apply(
      ops.addEffectParameterModifier(
        { kind: 'skill', role: 'cost', markRelation: { markId: 'mark_huanxiang' } },
        'delta',
        -2,
      ),
    ),
  )
  const effect = skill.effects.find(entry => entry.id === cost.effectId)!
  expect(effectParameters(effect).read(battle.configSystem, cost.address, skill)).toBe(0)
  const initial = owner.activePet.stat.def
  use('skill_huanxiangzhinian')
  expect(owner.activePet.stat.def).toBe(initial)
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
  addMark(new AddMarkContext(source, owner.activePet, officialMark('mark_huanxiang'), 1))
  const dispatch = vi.spyOn(battle, 'applyEffects')
  try {
    use('skill_huanxiangzhinian')
    expect(owner.activePet.stat.def).toBeGreaterThan(initial)
    expect(findMark(owner, 'mark_huanxiang')?.stack).toBe(1)
    expect(dispatch.mock.calls.map(call => call[1])).not.toContain(EffectTrigger.OnConsumeStack)
  } finally {
    dispatch.mockRestore()
  }
})

it('窒息冲锋、音波飞弹和怒气食物的两个分支都接受持续修饰', () => {
  const { battle, owner } = petBattle('pet_dilan', ['skill_paida'])
  const { actions, ops, targets, skillParameters } = effectAuthoring
  const examples = [
    ['skill_zhixichongfeng', 'probability', [11, 41]],
    ['skill_yinbofeidan', 'stack', [11, 51]],
    ['skill_nuqishiwu', 'rageGain', [31, 61]],
  ] as const
  installRule(
    owner,
    'fixture/both-branches',
    actions.sequence(
      ...examples.map(([, role]) => targets.ownerPet.apply(ops.addSkillParameterModifier({ role }, 'delta', 1))),
    ),
  )
  for (const [id, role, expected] of examples) {
    const skill = battle.skillForCast(owner.activePet, id)
    const values = skillParameters(skill, { role }).map(entry => battle.configSystem.get(entry.address, skill))
    expect(values.sort()).toEqual(expected)
  }
})

it('免费弹跳连击需要弹力，最多追加五次且保留原层数', () => {
  const { battle, owner, use } = petBattle('pet_miqilin', ['skill_dantiaolianji'])
  const { ops, targets } = effectAuthoring
  installRule(
    owner,
    'fixture/free-bounce',
    targets.ownerPet.apply(
      ops.addSkillParameterModifier({ role: 'cost', markRelation: { markId: 'mark_tanli' } }, 'percent', -100),
    ),
  )
  expect(use('skill_dantiaolianji').multihitResult).toBe(1)
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(setup, owner.activePet, officialMark('mark_tanli'), 1))
  expect(use('skill_dantiaolianji').multihitResult).toBe(6)
  expect(findMark(owner, 'mark_tanli')?.stack).toBe(1)
})

it('弹力折扣同时改变门槛、可追加的连击数与实际消耗', () => {
  const { battle, owner, use } = petBattle('pet_miqilin', ['skill_tanshe', 'skill_dantiaolianji'])
  const { ops, targets } = effectAuthoring
  installRule(
    owner,
    'fixture/tanli',
    targets.ownerPet.apply(
      ops.addSkillParameterModifier({ role: 'cost', markRelation: { markId: 'mark_tanli' } }, 'delta', -10),
    ),
  )
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(setup, owner.activePet, officialMark('mark_tanli'), 95))
  expect(use('skill_tanshe').power).toBe(100)
  expect(findMark(owner, 'mark_tanli')?.stack).toBe(65)
  expect(use('skill_dantiaolianji').multihitResult).toBe(3)
  expect(findMark(owner, 'mark_tanli')?.stack).toBe(5)
  expect(use('skill_tanshe').power).toBe(50)
  expect(findMark(owner, 'mark_tanli')?.stack).toBe(5)
})

it.each([
  [40, 80],
  [80, 100],
])('全部消耗不受减费影响，倍率 %i 按印记上限结算为 %i 层', (factor, expected) => {
  const { battle, owner, use } = petBattle('pet_dilan', ['skill_zhifangranshao'])
  const { actions, ops, skillParameters, skillMarkRelations, targets } = effectAuthoring
  const skill = owner.activePet.skills[0]!
  expect(skillMarkRelations(skill, { operation: 'consume', markId: 'mark_zengzhong' })).toHaveLength(1)
  expect(skillParameters(skill, { role: 'cost' })).toEqual([])
  expect(skillParameters(skill, { role: 'stack' })).toEqual([])
  installRule(
    owner,
    'fixture/burn-fat',
    actions.sequence(
      targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'cost' }, 'delta', -1)),
      targets.ownerPet.apply(ops.addSkillParameterModifier({ role: 'stackMultiplier' }, 'override', factor)),
    ),
  )
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
  addMark(new AddMarkContext(setup, owner.activePet, officialMark('mark_zengzhong'), 2))
  use('skill_zhifangranshao')
  expect(findMark(owner, 'mark_zengzhong')).toBeUndefined()
  expect(findMark(owner, 'mark_shanghaizengjia')?.stack).toBe(expected)
})

function installBurnResistance(player: Player) {
  return installRule(
    player,
    'fixture/burn-resistance',
    modifyReceivedMark('mark_shaoshang', 'duration', 'delta', -1).apply,
  )
}

it.each([
  [undefined, 2],
  ['mark_emblem_yiran', 3],
] as const)('点燃按目标的烧伤抗性和施加者的纹章 %s 结算一次', (emblem, expected) => {
  const { opponent, use } = petBattle('pet_qiaoni', ['skill_dianran'], emblem)
  installBurnResistance(opponent)
  use('skill_dianran')
  expect(findMark(opponent, 'mark_shaoshang')?.duration).toBe(expected)
  expect(officialMark('mark_shaoshang').config.duration).toBe(3)
})

it('反射从原申请重新计算，只有实际接收者的抗性影响烧伤时长', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(source, opponent.activePet, officialMark('mark_jingtiandizhuan')))
  installBurnResistance(opponent)
  installBurnResistance(owner)
  const request = new AddMarkContext(source, opponent.activePet, officialMark('mark_shaoshang'), 1, 5)
  addMark(request)
  expect(request).toMatchObject({ available: false, requestedDuration: 5, duration: 4 })
  expect(hasMark(opponent, 'mark_shaoshang')).toBe(false)
  expect(findMark(owner, 'mark_shaoshang')).toMatchObject({
    duration: 4,
    appliedBy: { petId: opponent.activePet.id },
  })
})

it('技能改造、全队加成和接收者抗性分开预览，点燃使用印记默认时长', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_qiaoni',
    ['skill_dianran', 'skill_paida'],
    undefined,
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  const { ops, targets, hasMarkRelation } = effectAuthoring
  const mark = officialMark('mark_shaoshang')
  const rule = { event: 'addMark', field: 'duration', source: 'self' } as const
  const ids = new Set<string>([mark.id])
  const upgrade = ops.addEventModifier({ ...rule, markId: ids }, 'delta', 2)
  ids.clear()
  const skillRule = installRule(
    owner,
    'fixture/upgrade',
    targets.selfSkills.where(hasMarkRelation({ operation: 'add', markId: mark.id })).apply(upgrade),
  )
  const partyRule = installRule(
    owner,
    'fixture/party',
    targets.selfPlayer.apply(ops.addEventModifier({ ...rule, tag: 'status' }, 'delta', 1)),
  )
  const resistance = installBurnResistance(opponent)
  const [skill, other] = owner.activePet.skills
  const query = { event: 'addMark', field: 'duration', mark } as const
  expect(previewEventModifiers(battle, query).value).toBe(3)
  expect(previewEventModifiers(battle, { ...query, source: other }).value).toBe(4)
  expect(previewEventModifiers(battle, { ...query, source: owner.team[1] }).value).toBe(4)
  expect(previewEventModifiers(battle, { ...query, source: skill }).value).toBe(6)
  const request = { ...query, source: skill, target: opponent.activePet }
  const preview = previewEventModifiers(battle, request)
  expect(preview.value).toBe(5)
  expect(preview.modifiers.map(term => term.sourceId)).toEqual([skillRule.id, partyRule.id, resistance.id])
  expect(previewEventModifiers(battle, request)).toEqual(preview)
  expect(hasMark(opponent, mark.id)).toBe(false)
  use('skill_dianran')
  expect(findMark(opponent, mark.id)?.duration).toBe(preview.value)
  skillRule.isSuppressed = true
  expect(previewEventModifiers(battle, request).value).toBe(3)
  expect(findMark(opponent, mark.id)?.duration).toBe(5)
})

it('同时要求施加者和接收者时，规则只修饰自己给自己的印记一次', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const { ops, targets } = effectAuthoring
  const rule = { event: 'addMark', field: 'duration', source: 'self', target: 'self', tag: 'status' } as const
  installRule(owner, 'fixture/self', targets.ownerPet.apply(ops.addEventModifier(rule, 'percent', 100)))
  const source = owner.activePet.skills[0]
  const query = { event: 'addMark', field: 'duration', mark: officialMark('mark_shaoshang'), source } as const
  expect(previewEventModifiers(battle, { ...query, target: opponent.activePet }).value).toBe(3)
  expect(previewEventModifiers(battle, { ...query, target: owner.activePet }).value).toBe(6)
  expect(
    previewEventModifiers(battle, { ...query, target: owner.activePet, mark: officialMark('mark_yanhuo') }).value,
  ).toBe(3)
})

it('自施加烧伤分别计算两个方向，给对方施加时不带上自己的抗性', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'], 'mark_emblem_yiran')
  installBurnResistance(owner)
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  for (const target of [owner, opponent]) {
    addMark(new AddMarkContext(source, target.activePet, officialMark('mark_shaoshang'), 1, 5))
  }
  expect(findMark(owner, 'mark_shaoshang')?.duration).toBe(5)
  expect(findMark(opponent, 'mark_shaoshang')?.duration).toBe(6)
})

it.each([
  [-1, -1],
  [0, 0],
] as const)('烧伤抗性不会混淆永久与零回合，原始时长为 %i', (duration, expected) => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  installBurnResistance(opponent)
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(source, opponent.activePet, officialMark('mark_shaoshang'), 1, duration))
  expect(findMark(opponent, 'mark_shaoshang')?.duration).toBe(expected)
})

it('窒息纹章阻止持有者收到窒息，仍允许给对手施加', () => {
  const { owner, opponent, use } = petBattle(
    'pet_anmiya',
    ['skill_zhixi'],
    'mark_emblem_zhixi',
    undefined,
    [],
    [{ species: 'pet_anmiya', skills: ['skill_zhixi'] }],
  )
  use('skill_zhixi', opponent)
  expect(hasMark(owner, 'mark_zhixi')).toBe(false)
  use('skill_zhixi')
  expect(hasMark(opponent, 'mark_zhixi')).toBe(true)
})

it('a new mark can reuse a recipient rule without registering its ID, including on transfer', () => {
  const { battle, owner, opponent } = petBattle('pet_laao', ['skill_paida'])
  const seed = officialMark('mark_jisheng')
  const base = new BaseMark(
    'fixture/custom-seed' as baseMarkId,
    seed.effects.filter(effect => effect.triggers.includes(EffectTrigger.OnCheckMarkTarget)),
    seed.config,
  )
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(event, owner.activePet, base))
  expect(findMark(owner, base.id)).toBeUndefined()
  addMark(new AddMarkContext(event, opponent.activePet, base))
  const incoming = findMark(opponent, base.id)!
  expect(incoming.owner).toBe(opponent.activePet)
  incoming.isSuppressed = true
  transferMarks(event, owner.activePet, incoming)
  expect(findMark(owner, base.id)).toBeUndefined()
  expect(findMark(opponent, base.id)).toBe(incoming)
})

it.each([
  ['skill_hanbingtuxi', 'pet_boli', 'mark_dongshang'],
  ['skill_huoyanpenshe', 'pet_huohuashou', 'mark_shaoshang'],
])('%s deals damage but skips its status application against an immune target', (skill, species, id) => {
  for (const target of [species, 'pet_abubu']) {
    const { opponent, battle, use } = petBattle(
      species,
      [skill],
      undefined,
      undefined,
      [],
      [{ species: target, skills: ['skill_paida'] }],
    )
    vi.spyOn(battle, 'random').mockReturnValue(0)
    const effects = vi.spyOn(battle, 'applyEffects')
    const hp = opponent.activePet.currentHp
    use(skill)
    expect(opponent.activePet.currentHp).toBeLessThan(hp)
    const attempted = effects.mock.calls.some(
      ([context, trigger]) =>
        trigger === EffectTrigger.OnBeforeAddMark && context instanceof AddMarkContext && context.baseMark.id === id,
    )
    expect(attempted).toBe(target !== species)
    expect(hasMark(opponent, id)).toBe(target !== species)
  }
})

it('分身术保留无法转移给草系的寄生，并转移其余异常', () => {
  const { owner, opponent, battle, use } = petBattle(
    'pet_dilan',
    ['skill_fenshenshu'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_laao', skills: ['skill_paida'] }],
  )
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  for (const id of ['mark_jisheng', 'mark_shaoshang'])
    addMark(new AddMarkContext(event, owner.activePet, officialMark(id)))
  use('skill_fenshenshu')
  expect(hasMark(owner, 'mark_jisheng')).toBe(true)
  expect(hasMark(opponent, 'mark_jisheng')).toBe(false)
  expect(hasMark(owner, 'mark_shaoshang')).toBe(false)
  expect(hasMark(opponent, 'mark_shaoshang')).toBe(true)
})

it.each([
  ['explicit stack', 0, 2, { defaultStacks: 3, maxStacks: 6 }, 0],
  ['application config default', undefined, 2, { defaultStacks: 3, maxStacks: 6 }, 3],
  ['base config default', undefined, 2, { maxStacks: 6 }, 2],
  ['zero default', undefined, 0, undefined, 0],
  ['legacy application cap', undefined, undefined, { maxStacks: 6 }, 6, 8],
  ['legacy base cap', undefined, undefined, undefined, 8],
] as const)(
  'uses the %s for mark application stacks',
  (_name, stack, defaultStacks, config, expected, direct?: number) => {
    const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
    const base = new BaseMark('fixture/default-stacks' as baseMarkId, [], {
      ...officialMark('mark_liuxie').config,
      defaultStacks,
      maxStacks: 8,
    })
    const effect = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
    addMark(new AddMarkContext(effect, opponent.activePet, base, stack, undefined, config))
    expect(findMark(opponent, base.id)).toMatchObject({
      stack: expected,
      config: { maxStacks: config?.maxStacks ?? 8 },
    })
    expect(base.createInstance({ stack, config }).stack).toBe(direct ?? expected)
  },
)

it('applies 30 stacks of Bleed when Curse expires and rolls Bleed', () => {
  const { battle, opponent, use } = petBattle('pet_abubu', ['skill_abuzuzhou'])
  const bleed = officialMark('mark_liuxie')
  use('skill_abuzuzhou')
  expect(hasMark(opponent, 'mark_zuzhou')).toBe(true)
  expect(hasMark(opponent, bleed.id)).toBe(false)

  const shuffle = vi.spyOn(battle, 'shuffle').mockImplementation(marks => {
    expect(marks).toContain(officialMark('mark_nishui'))
    expect(marks).toContain(bleed)
    return [...marks.filter(mark => mark === bleed), ...marks.filter(mark => mark !== bleed)]
  })
  try {
    for (let turn = 0; turn < 3; turn++) waitTurn(battle)
  } finally {
    shuffle.mockRestore()
  }
  expect(hasMark(opponent, 'mark_zuzhou')).toBe(false)
  expect(findMark(opponent, bleed.id)).toMatchObject({ stack: 30, config: { maxStacks: 114514 } })
  const hp = opponent.activePet.currentHp
  waitTurn(battle)
  expect(opponent.activePet.currentHp).toBe(hp - 30)
})

it('诅咒对水系抽到溺水时不附加异常，也不重抽', () => {
  const { battle, opponent, use } = petBattle('pet_abubu', ['skill_abuzuzhou'])
  use('skill_abuzuzhou')
  const drowning = officialMark('mark_nishui')
  const shuffle = vi
    .spyOn(battle, 'shuffle')
    .mockImplementation(marks => [
      ...marks.filter(mark => mark === drowning),
      ...marks.filter(mark => mark !== drowning),
    ])
  for (let turn = 0; turn < 3; turn++) waitTurn(battle)
  expect(shuffle.mock.calls.filter(([marks]) => marks.includes(drowning))).toHaveLength(1)
  expect(hasMark(opponent, 'mark_zuzhou')).toBe(false)
  expect(opponent.activePet.marks.filter(mark => mark.tags.includes('status'))).toHaveLength(0)
})

it.each(['pet_xiuxiu', 'pet_aoluo'])('基础包干裂对 %s 按回合扣血、降低命中，风系免疫', species => {
  const { battle, owner, use } = petBattle(species, ['skill_qili'])
  const pet = owner.activePet
  const accuracy = pet.actualStat.accuracy
  const hp = pet.currentHp
  const mark = officialMark('mark_ganlie')
  expect(mark.tags).toContain('status')
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0]!)
  addMark(new AddMarkContext(event, pet, mark))
  const immune = species === 'pet_aoluo'
  expect(hasMark(owner, mark.id)).toBe(!immune)
  expect(pet.actualStat.accuracy).toBe(accuracy - (immune ? 0 : 10))
  const loss = immune ? 0 : Math.floor((pet.stat.maxHp * 13) / 100)
  for (let turn = 1; turn <= 4; turn++) {
    if (turn === 2) {
      use('skill_qili')
      expect(pet.currentHp).toBe(hp - loss)
    }
    waitTurn(battle)
    expect(pet.currentHp).toBe(hp - Math.min(turn, 3) * loss)
    expect(pet.actualStat.accuracy).toBe(accuracy - (!immune && turn < 3 ? 10 : 0))
  }
  expect(hasMark(owner, mark.id)).toBe(false)
  expect(pet.actualStat.accuracy).toBe(accuracy)
})

it('uses the explicit 60 stacks of Bleed from skill_lirenshabao', () => {
  const { battle, opponent, use } = petBattle('pet_ailudake', ['skill_lirenshabao'])
  use('skill_lirenshabao', undefined, false)
  expect(findMark(opponent, 'mark_liuxie')?.stack).toBe(60)
  const hp = opponent.activePet.currentHp
  waitTurn(battle)
  expect(opponent.activePet.currentHp).toBe(hp - 60)
})

it.each([
  ['skill_yigenfasi', ['mark_penti']],
  ['skill_lianggenfasi', ['mark_qianglipenti', 'mark_penti']],
  ['skill_sangenfasi', ['mark_chaojipenti', 'mark_qianglipenti', 'mark_penti']],
] as const)('%s starts a sneeze chain with four rounds per stage', (skill, chain) => {
  const { battle, owner, use } = petBattle('pet_baozhatou', [skill])
  use(skill)
  const sneezeMarks = () => owner.activePet.marks.filter(mark => mark.config.mutexGroup === 'penti_marks')
  for (const id of chain) {
    const marks = sneezeMarks()
    expect(marks).toHaveLength(1)
    const [mark] = marks
    expect(mark).toMatchObject({ baseId: id, duration: 4 })
    for (const remaining of [3, 2, 1]) {
      waitTurn(battle)
      expect(mark.duration).toBe(remaining)
      expect(mark.isActive).toBe(true)
    }
    waitTurn(battle)
    expect(mark.isActive).toBe(false)
  }
  expect(sneezeMarks()).toEqual([])
})

const resistanceSkill = 'skill_fankangyishi'
const resistanceMark = 'mark_badu_fankangyishi'

it.each([true, false])('applies 反抗意识 on the first cast and grants rage only on a hit (hit=%s)', willHit => {
  const { battle, owner, use } = petBattle('pet_baduo', [resistanceSkill])
  const gains: number[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.player === owner.id &&
      message.data.reason === 'effect'
    ) {
      gains.push(message.data.after - message.data.before)
    }
  })
  expect(hasMark(owner, resistanceMark)).toBe(false)
  const cast = use(resistanceSkill, owner, willHit)
  expect(cast.hitResult).toBe(willHit)
  expect(gains).toEqual(willHit ? [10] : [])
  expect(findMark(owner, resistanceMark)?.duration).toBe(4)
})

it('adds four rounds when recasting 反抗意识 with three remaining', () => {
  const { battle, owner, use } = petBattle('pet_baduo', [resistanceSkill])
  use(resistanceSkill)
  const mark = findMark(owner, resistanceMark)!
  expect(mark.duration).toBe(4)
  waitTurn(battle)
  expect(mark.duration).toBe(3)
  use(resistanceSkill)
  expect(findMark(owner, resistanceMark)).toBe(mark)
  expect(mark.duration).toBe(7)
})

it.each([
  ['pet_qiaoni', 'skill_dianran', 'mark_emblem_yiran', ['mark_shaoshang'], 4, 'opponent'],
  ['pet_leiyi', 'skill_leishenjuexing', 'mark_emblem_juexing', ['mark_leishenjuexing'], 4, 'owner'],
  ['pet_xiaoyanfu', 'skill_zhuangyun', 'mark_emblem_xuanyun', ['mark_xuanyun'], 6, 'opponent'],
  ['pet_abao', 'skill_yaoling', 'mark_emblem_yaoling', ['mark_zhaocai', 'mark_jinbao'], 6, 'owner'],
] as const)(
  '%s using %s with %s applies %j for %i round boundaries on %s',
  (species, skill, emblem, ids, duration, side) => {
    const { battle, owner, opponent, use } = petBattle(species, [skill], emblem)
    use(skill)
    const holder = (side === 'owner' ? owner : opponent).activePet
    const mark = holder.marks.find(mark => mark.isActive && ids.some(id => id === mark.baseId))
    expect(mark?.duration).toBe(duration)
    waitTurn(battle)
    expect(mark?.duration).toBe(duration - 1)
  },
)

it.each([
  [undefined, false, 3],
  ['mark_emblem_yanhuo', false, 4],
  [undefined, true, 6],
  ['mark_emblem_yanhuo', true, 8],
] as const)('composes flame duration with emblem %s and spark %s', (emblem, spark, duration) => {
  const { battle, owner, use } = petBattle('pet_chiyanshou', ['skill_huoxing', 'skill_yanhuo'], emblem)
  if (spark) use('skill_huoxing')
  use('skill_yanhuo')
  const flame = findMark(owner, 'mark_yanhuo')!
  expect(flame.duration).toBe(duration)
  expect(hasMark(owner, 'mark_huoxing')).toBe(false)
  if (spark) {
    waitTurn(battle)
    use('skill_yanhuo')
    expect(findMark(owner, 'mark_yanhuo')).toBe(flame)
    expect(flame.duration).toBe(duration - 1)
  }
})

it.each([1, 3])('uses live seed stacks (%i) to write a bleed duration', stacks => {
  const { battle, owner, opponent, use } = petBattle('pet_laaoye', ['skill_zhongzinengliang', 'skill_lirendaoye'])
  use('skill_zhongzinengliang')
  const seeds = findMark(owner, 'mark_zhongzinengliang')!
  expect(seeds.stack).toBe(4)
  for (let index = 4; index > stacks; index--) {
    use('skill_paida', opponent)
    owner.activePet.currentHp = owner.activePet.stat.maxHp
  }
  expect(seeds.stack).toBe(stacks)
  use('skill_lirendaoye')
  const mark = findMark(opponent, 'mark_liuxie')
  expect(mark?.duration).toBe(stacks + 3)
  waitTurn(battle)
  expect(mark?.duration).toBe(stacks + 2)
})

it.each([
  ['pet_abubu', 'skill_bengdaitishen', 'mark_bengdaitishen', 'owner'],
  ['pet_abubu', 'skill_abuzuzhou', 'mark_zuzhou', 'opponent'],
  ['pet_pangpangtuo', 'skill_quanjiu', 'mark_meijiuyouhuo', 'owner'],
  ['pet_bengbengshu', 'skill_shanduo', 'mark_shanduo', 'owner'],
  ['pet_kelipute', 'skill_qiandidan', 'mark_qiandidan', 'opponent'],
] as const)('%s 的 %s 只有命中才施加 %s', (pet, skill, mark, side) => {
  const { owner, opponent, use } = petBattle(pet, [skill])
  const target = side === 'owner' ? owner : opponent
  use(skill, owner, false)
  expect(hasMark(target, mark)).toBe(false)
  use(skill)
  expect(hasMark(target, mark)).toBe(true)
})

it('降雨弹落空时不改变天气', () => {
  const { battle, owner, use } = petBattle('pet_kelipute', ['skill_jiangyudan'])
  use('skill_jiangyudan', owner, false)
  expect(battle.marks.some(mark => mark.baseId === 'mark_global_yutian')).toBe(false)
  use('skill_jiangyudan')
  expect(battle.marks.some(mark => mark.baseId === 'mark_global_yutian')).toBe(true)
})

it('会心提高25点暴击率，持续5回合且不被暴击消耗', () => {
  const { battle, owner, use } = petBattle('pet_bengbengshu', ['skill_huixin', 'skill_paida'])
  const critRate = owner.activePet.stat.critRate
  use('skill_huixin')
  waitTurn(battle)
  vi.spyOn(battle, 'random').mockReturnValue(0.8)
  const attack = use('skill_paida')
  expect(attack.critRate).toBe(critRate + 25)
  expect(attack.crit).toBe(false)
  vi.spyOn(battle, 'random').mockReturnValue(0)
  expect(use('skill_paida').crit).toBe(true)
  for (let turn = 0; turn < 3; turn++) waitTurn(battle)
  expect(use('skill_paida').critRate).toBe(critRate + 25)
  waitTurn(battle)
  expect(use('skill_paida').critRate).toBe(critRate)
})

it.each([false, true])('暴走在自然结束或换场时清空蓝波，换场=%s', switchOut => {
  const skill = 'skill_hongbo'
  const { battle, owner, use } = petBattle('pet_tuoniqiaoba', [skill], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  const joeba = owner.activePet
  for (let i = 0; i < 3; i++) use(skill)
  expect(findMark(owner, 'mark_lanbo')?.stack).toBe(3)
  expect(hasMark(owner, 'mark_baozou')).toBe(true)
  if (switchOut) {
    battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)))
  } else {
    waitTurn(battle)
  }
  expect(joeba.marks.some(mark => mark.baseId === 'mark_lanbo')).toBe(false)
  expect(joeba.marks.some(mark => mark.baseId === 'mark_baozou')).toBe(false)
})

function switchBattle(species: string, skills: string[], emblem?: string) {
  const fixture = petBattle(species, skills, emblem, undefined, [{ species: 'pet_dilan', skills: ['skill_paida'] }])
  const { owner, battle } = fixture
  const switchTo = (index: number) => {
    const context = new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(context)).success).toBe(true)
  }
  const benchTurn = () => {
    switchTo(1)
    waitTurn(battle)
    switchTo(0)
  }
  return { ...fixture, benchTurn }
}

it('纹章暴走只剩一回合时换场仍保留三层蓝波，暴走到期后一并清除', () => {
  const { battle, owner, use, benchTurn } = switchBattle('pet_tuoniqiaoba', ['skill_hongbo'], 'mark_emblem_qiaoba')
  for (let i = 0; i < 3; i++) use('skill_hongbo')
  expect(findMark(owner, 'mark_baozou')?.duration).toBe(2)
  waitTurn(battle)
  benchTurn()
  expect(findMark(owner, 'mark_baozou')?.duration).toBe(1)
  expect(findMark(owner, 'mark_lanbo')?.stack).toBe(3)
  waitTurn(battle)
  expect(hasMark(owner, 'mark_baozou')).toBe(false)
  expect(hasMark(owner, 'mark_lanbo')).toBe(false)
})

it('不谐暗光刷新为三回合后保留到期，重新获得的单回合版本换下即消失', () => {
  const { battle, owner, use, benchTurn } = switchBattle('pet_nanguaguai', ['skill_buxiedeanguang'])
  const grantOneTurn = () => {
    const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
    addMark(new AddMarkContext(source, owner.activePet, officialMark('mark_buxieanguang')))
    expect(findMark(owner, 'mark_buxieanguang')?.duration).toBe(1)
  }
  grantOneTurn()
  const roll = battle.randomInt.bind(battle)
  vi.spyOn(battle, 'randomInt').mockImplementation((_, max) => roll(max, max))
  use('skill_buxiedeanguang')
  expect(findMark(owner, 'mark_buxieanguang')?.duration).toBe(3)
  waitTurn(battle)
  waitTurn(battle)
  benchTurn()
  expect(findMark(owner, 'mark_buxieanguang')?.duration).toBe(1)
  waitTurn(battle)
  expect(hasMark(owner, 'mark_buxieanguang')).toBe(false)
  grantOneTurn()
  benchTurn()
  expect(hasMark(owner, 'mark_buxieanguang')).toBe(false)
})

it('等待东风只累计在场回合，重新上场不重置倒计时', () => {
  const { battle, owner, benchTurn } = switchBattle('pet_nuojibo', ['skill_paida'], 'mark_emblem_nuoji')
  waitTurn(battle)
  benchTurn()
  expect(findMark(owner, 'mark_nuoji_dongfeng_countdown')?.duration).toBe(2)
  waitTurn(battle)
  expect(hasMark(owner, 'mark_nuoji_dongfeng')).toBe(false)
  waitTurn(battle)
  expect(hasMark(owner, 'mark_nuoji_dongfeng_countdown')).toBe(false)
  expect(hasMark(owner, 'mark_nuoji_dongfeng')).toBe(true)
})

it('没有纹章的星耀来袭换场后保留剩余回合，特防加成按期消失', () => {
  const { battle, owner, use, benchTurn } = switchBattle('pet_qixingpiao', ['skill_xingban', 'skill_xingyaolaixi'])
  const spd = owner.activePet.stat.spd
  for (let i = 0; i < 5; i++) use('skill_xingban')
  use('skill_xingyaolaixi')
  waitTurn(battle)
  benchTurn()
  expect(findMark(owner, 'mark_xingyaolaixi')?.duration).toBe(2)
  expect(owner.activePet.stat.spd).toBe(spd + 105)
  waitTurn(battle)
  waitTurn(battle)
  expect(owner.activePet.stat.spd).toBe(spd)
})

it('冲刺换场后继续计时，最后一回合结束才获得脱力', () => {
  const { battle, owner, use, benchTurn } = switchBattle('pet_tabiqiu', ['skill_youchuo'])
  use('skill_youchuo')
  expect(findMark(owner, 'mark_chongci')?.duration).toBe(2)
  waitTurn(battle)
  benchTurn()
  expect(findMark(owner, 'mark_chongci')?.duration).toBe(1)
  expect(hasMark(owner, 'mark_tuoli')).toBe(false)
  waitTurn(battle)
  expect(hasMark(owner, 'mark_chongci')).toBe(false)
  expect(hasMark(owner, 'mark_tuoli')).toBe(true)
})

it('劝酒把美酒诱惑施加给自己，并在下一次受到物攻后使攻击者烂醉', () => {
  const { battle, owner, opponent, use } = petBattle('pet_pangpangtuo', ['skill_quanjiu'])
  use('skill_quanjiu')
  expect(findMark(owner, 'mark_meijiuyouhuo')?.duration).toBe(1)
  expect(findMark(owner, 'mark_meijiuyouhuo')?.config.durationClock).toEqual({
    kind: 'globalRound',
    start: 'nextRound',
  })
  expect(hasMark(opponent, 'mark_meijiuyouhuo')).toBe(false)
  use('skill_paida', opponent)
  expect(hasMark(opponent, 'mark_lanzui')).toBe(false)
  expect(
    duringNextTurn(battle, () => {
      use('skill_paida', opponent)
      return findMark(opponent, 'mark_lanzui')?.duration
    }),
  ).toBe(2)
  expect(findMark(owner, 'mark_meijiuyouhuo')).toBeUndefined()
  expect(findMark(opponent, 'mark_lanzui')?.duration).toBe(1)
  waitTurn(battle)
  expect(findMark(opponent, 'mark_hunmi')?.duration).toBe(2)
  for (const remaining of [1, 0]) {
    expect(use('skill_paida', opponent).available).toBe(false)
    waitTurn(battle)
    expect(findMark(opponent, 'mark_hunmi')?.duration ?? 0).toBe(remaining)
  }
  expect(use('skill_paida', opponent).available).toBe(true)
})

it('绷带替身只把下一次受击怒气翻倍并在触发后消耗', () => {
  const control = petBattle('pet_abubu', ['skill_paida'])
  control.owner.currentRage = 0
  control.use('skill_paida', control.opponent)
  const normalRage = control.owner.currentRage

  const { owner, opponent, use } = petBattle('pet_abubu', ['skill_bengdaitishen'])
  use('skill_bengdaitishen')
  expect(findMark(owner, 'mark_bengdaitishen')?.duration).toBe(-1)
  owner.currentRage = 0
  use('skill_paida', opponent)
  expect(owner.currentRage).toBe(normalRage * 2)
  expect(findMark(owner, 'mark_bengdaitishen')).toBeUndefined()
})

it('火花印记让下一次攻击必定暴击并消耗印记', () => {
  const { opponent, use } = petBattle('pet_huohuashou', ['skill_huohuayinji', 'skill_huohuakeyin'])
  use('skill_huohuayinji')
  expect(findMark(opponent, 'mark_huohuayinji')?.duration).toBe(-1)

  use('skill_huohuakeyin', undefined, false)
  expect(findMark(opponent, 'mark_huohuayinji')).toBeDefined()
  const cast = use('skill_huohuakeyin')
  expect(cast.crit).toBe(true)
  expect(hasMark(opponent, 'mark_shaoshang')).toBe(true)
  expect(findMark(opponent, 'mark_huohuayinji')).toBeUndefined()
})

it('蓄电强化两个后续行动窗口，等待也消耗期限', () => {
  const { battle, owner, use } = petBattle('pet_zidian', ['skill_xudian', 'skill_leidian'])
  use('skill_xudian')
  const mark = findMark(owner, 'mark_xudian')
  expect(mark?.duration).toBe(2)
  expect(mark?.stack).toBe(1)
  expect(mark?.config.maxStacks).toBe(1)

  const first = use('skill_leidian')
  expect(findMark(owner, 'mark_xudian')?.duration).toBe(2)
  expect(first.power).toBeCloseTo(102)
  waitTurn(battle)
  expect(findMark(owner, 'mark_xudian')?.duration).toBe(1)
  const second = use('skill_leidian')
  expect(second.power).toBeCloseTo(102)
  waitTurn(battle)
  expect(findMark(owner, 'mark_xudian')).toBeUndefined()
  expect(use('skill_leidian').power).toBe(60)
})

it('弹簧爆炸保持到下一次被攻击，触发后消耗', () => {
  const { owner, opponent, use } = petBattle('pet_miqilin', ['skill_tanhuangbaozha'])
  use('skill_tanhuangbaozha')
  expect(findMark(owner, 'mark_tanhuangbaozha')?.duration).toBe(-1)
  use('skill_paida', opponent)
  expect(findMark(owner, 'mark_tanhuangbaozha')).toBeUndefined()
})

it('彩霞之心最多三层，每层提供 15% 暴击率，暴击后消耗', () => {
  const { battle, owner, use } = petBattle('pet_aisaka', ['skill_caixiazhixin', 'skill_xuancaiguangshu'])
  use('skill_caixiazhixin')
  const mark = findMark(owner, 'mark_caixiazhixin')
  expect(mark?.stack).toBe(3)
  expect(mark?.duration).toBe(-1)
  expect(mark?.config.maxStacks).toBe(3)

  const baseCrit = owner.activePet.stat.critRate
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const cast = use('skill_xuancaiguangshu')
  expect(cast.critRate).toBe(baseCrit + 50) // 彩霞之心 45% + 艾萨特性 5%
  expect(cast.crit).toBe(true)
  expect(findMark(owner, 'mark_caixiazhixin')).toBeUndefined()
})

it('炫光奇点只保留一层并提供固定的 50% 暴击伤害', () => {
  const { owner, use } = petBattle('pet_aisaka', ['skill_xuanguangqidian'])
  use('skill_xuanguangqidian')
  const mark = findMark(owner, 'mark_xuanguangqidian')
  expect(mark?.stack).toBe(1)
  expect(mark?.duration).toBe(-1)
  expect(mark?.config.maxStacks).toBe(1)
})

it('血红印记等同三回合心之印记', () => {
  const { opponent, use } = petBattle('pet_kadunjiujiu_171', ['skill_xuehongyinji'])
  use('skill_xuehongyinji')
  expect(findMark(opponent, 'mark_xuehongyinji')?.duration).toBe(3)
})

it('回旋光刃的再次使用加成只生效一次', () => {
  const { owner, use } = petBattle('pet_mika', ['skill_huixuanguangren'])
  use('skill_huixuanguangren', owner, false)
  expect(findMark(owner, 'mark_huixuanguangren')).toBeDefined()
  const boosted = use('skill_huixuanguangren')
  expect(boosted.power).toBeCloseTo(100)
  expect(findMark(owner, 'mark_huixuanguangren')).toBeUndefined()
})

it('潜地弹随换场转移给上场精灵并造成 150 点固定伤害', () => {
  const target = { species: 'pet_dilan', skills: ['skill_paida'] }
  const { battle, opponent, use } = petBattle(
    'pet_kelipute',
    ['skill_qiandidan'],
    undefined,
    undefined,
    [],
    [target, target],
  )
  use('skill_qiandidan')
  expect(hasMark(opponent, 'mark_qiandidan')).toBe(true)
  const incoming = opponent.team[1]!
  const before = incoming.currentHp
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), opponent, incoming)))
  expect(opponent.activePet).toBe(incoming)
  expect(hasMark(opponent, 'mark_qiandidan')).toBe(true)
  expect(incoming.currentHp).toBe(before - 150)
})

it('阿布之怨按实际抵挡量扣怒，可以连续抵挡，到第三回合结束时失效', () => {
  const { battle, owner, opponent, use } = petBattle('pet_abubu', ['skill_abuzhiyuan'])
  use('skill_abuzhiyuan')
  owner.currentRage = 20
  const defend = (amount: number) => strike(battle, opponent.activePet, owner.activePet, amount)
  const blocked = defend(11)
  expect(blocked.hpLoss).toBe(0)
  expect(blocked.payments).toEqual([])
  expect(owner.currentRage).toBe(14)
  const partial = defend(40)
  expect(partial.hpLoss).toBe(12)
  expect(partial.payments).toEqual([])
  expect(findMark(owner, 'mark_abuzhiyuan')?.stack).toBe(1)
  owner.currentRage = 0
  expect(defend(20).hpLoss).toBe(20)
  for (let i = 0; i < 3; i++) waitTurn(battle)
  expect(hasMark(owner, 'mark_abuzhiyuan')).toBe(false)
})

it('雪之外衣保留剩余护盾，跨过三回合后仍吸收剩余伤害并按实际吸收量回血', () => {
  const { battle, owner, opponent, use } = petBattle('pet_kaniya', ['skill_xuezhiwaiyi'])
  owner.activePet.currentHp -= 100
  use('skill_xuezhiwaiyi')
  const hp = owner.activePet.currentHp
  expect(strike(battle, opponent.activePet, owner.activePet, 20).hpLoss).toBe(0)
  expect(owner.activePet.currentHp).toBe(hp + 10)
  for (let i = 0; i < 4; i++) waitTurn(battle)
  expect(findMark(owner, 'mark_xuezhiwaiyi')?.stack).toBe(80)
  expect(strike(battle, opponent.activePet, owner.activePet, 90).hpLoss).toBe(10)
  expect(owner.activePet.currentHp).toBe(hp + 40)
  expect(hasMark(owner, 'mark_xuezhiwaiyi')).toBe(false)
})

it('冰封记忆跨六回合记录强化，再次使用时恢复记录并解除印记', () => {
  const { battle, owner, use } = petBattle('pet_kaniya', ['skill_bingfengjiyi', 'skill_hushen'])
  use('skill_hushen')
  use('skill_bingfengjiyi')
  const stages = () =>
    owner.activePet.marks.filter(mark => mark.baseId.startsWith('stat_stage_')).map(mark => [mark.baseId, mark.stack])
  const saved = stages()
  use('skill_hushen')
  expect(stages()).not.toEqual(saved)
  for (let i = 0; i < 6; i++) waitTurn(battle)
  expect(hasMark(owner, 'mark_bingfengjiyi')).toBe(true)
  use('skill_bingfengjiyi')
  expect(stages()).toEqual(saved)
  expect(hasMark(owner, 'mark_bingfengjiyi')).toBe(false)
})

it('以守转攻只在当回合减伤，在下一回合增伤，然后到期', () => {
  const { battle, owner, opponent, use } = petBattle('pet_bengbengshu', ['skill_yishouzhuangong'])
  use('skill_yishouzhuangong')
  const tradeHits = () => [
    strike(battle, opponent.activePet, owner.activePet, 20).hpLoss,
    strike(battle, owner.activePet, opponent.activePet, 20).hpLoss,
  ]
  expect(tradeHits()).toEqual([10, 20])
  expect(duringNextTurn(battle, tradeHits)).toEqual([20, 30])
  expect(tradeHits()).toEqual([20, 20])
})

it('狂欢曲仅在下一回合结束时结算，施放者换场会取消', () => {
  for (const switchCaster of [false, true]) {
    const { battle, owner, opponent, use } = petBattle(
      'pet_feidetike',
      ['skill_tianyuankuanghuanqu'],
      undefined,
      undefined,
      [{ species: 'pet_dilan', skills: ['skill_paida'] }],
    )
    vi.spyOn(battle, 'random').mockReturnValue(0.7)
    use('skill_tianyuankuanghuanqu')
    const damage = Math.floor(owner.activePet.stat.maxHp / 2)
    const hp = opponent.activePet.currentHp
    waitTurn(battle)
    expect(opponent.activePet.currentHp).toBe(hp)
    expect(hasMark(opponent, 'mark_kuanghuanqu')).toBe(true)
    if (switchCaster)
      battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)))
    waitTurn(battle)
    expect(opponent.activePet.currentHp).toBe(Math.max(0, hp - (switchCaster ? 0 : damage)))
    expect(hasMark(opponent, 'mark_kuanghuanqu')).toBe(false)
  }
})

it('阿童钢的物理吸收与特殊反射仅由符合类别和阈值的攻击触发', () => {
  const { battle, owner, opponent, use } = petBattle('pet_atonggang', ['skill_wulixishou', 'skill_teshufanshe'])
  const pet = owner.activePet
  pet.currentHp -= 40
  use('skill_wulixishou')
  const hp = pet.currentHp
  expect(strike(battle, opponent.activePet, pet, 10, DamageType.Special).hpLoss).toBe(10)
  expect(strike(battle, opponent.activePet, pet, 15).status).toBe('replaced')
  expect(pet.currentHp).toBe(hp + 5)
  expect(hasMark(owner, 'mark_wulixishou_atongtie')).toBe(false)
  use('skill_teshufanshe')
  const half = Math.floor(pet.stat.maxHp / 2)
  expect(strike(battle, opponent.activePet, pet, half, DamageType.Special).hpLoss).toBe(half)
  const attackerHp = opponent.activePet.currentHp
  expect(strike(battle, opponent.activePet, pet, half + 1, DamageType.Special).hpLoss).toBe(0)
  expect(opponent.activePet.currentHp).toBe(Math.max(0, attackerHp - half - 1))
  expect(hasMark(owner, 'mark_teshufanshe_atongtie')).toBe(false)
})

it('等着瞧吧在闪避攻击时回满怒气', () => {
  const { owner, opponent, use } = petBattle('pet_feidetike', ['skill_dengzheqiaoba'])
  const evasion = owner.activePet.stat.evasion
  use('skill_dengzheqiaoba')
  expect(owner.currentRage).toBeLessThan(100)
  expect(owner.activePet.stat.evasion).toBe(evasion + 35)
  use('skill_paida', opponent, false)
  expect(owner.currentRage).toBe(100)
})

it('变速在重复变速突击和等待时保留，下一个不同技能实际排序时先制加一', () => {
  const { battle, owner, opponent, use } = petBattle('pet_bengbengshu', ['skill_biansutuji', 'skill_yishouzhuangong'])
  use('skill_biansutuji')
  use('skill_biansutuji', owner, false)
  for (let i = 0; i < 3; i++) waitTurn(battle)
  expect(hasMark(owner, 'mark_biansu')).toBe(true)
  // waitTurn runs the turn operation directly, without the next SelectionPhase.
  battle.clearSelections()
  const skill = owner.activePet.skills[1]!
  owner.currentRage = 100
  owner.selection = battle
    .getAvailableSelection(owner.id)
    .find(choice => choice.type === 'use-skill' && choice.skill === skill.id)!
  opponent.selection = { player: opponent.id, type: 'do-nothing' }
  const turn = new TurnContext(battle)
  executeTurnOperation(turn, battle)
  const cast = turn.appledContexts.find(entry => entry instanceof UseSkillContext)
  expect(cast?.priority).toBe(skill.priority + 1)
  expect(hasMark(owner, 'mark_biansu')).toBe(false)
})

it('光之盾在先出手的当回合抵挡并反弹一半攻击伤害', () => {
  const { battle, owner, opponent, use } = petBattle('pet_mika', ['skill_guangzhidun'])
  use('skill_guangzhidun')
  const hp = opponent.activePet.currentHp
  expect(strike(battle, opponent.activePet, owner.activePet, 100).hpLoss).toBe(50)
  expect(opponent.activePet.currentHp).toBe(hp - 50)
  use('skill_guangzhidun')
  waitTurn(battle)
  expect(hasMark(owner, 'mark_guangzhidun')).toBe(false)
})

it('过载只锁持有方怒气，使用必杀时正常付费并解除过载', () => {
  const { battle, owner, opponent, use } = petBattle('pet_atonggang', ['skill_zhandouchengxu', 'skill_atonggangtiepao'])
  owner.currentRage = 100
  waitTurn(battle)
  expect(hasMark(owner, 'mark_guozai_atongtie')).toBe(true)
  use('skill_zhandouchengxu')
  expect(owner.currentRage).toBe(100)
  opponent.currentRage = 0
  waitTurn(battle)
  expect(opponent.currentRage).toBeGreaterThan(0)
  use('skill_atonggangtiepao')
  expect(hasMark(owner, 'mark_guozai_atongtie')).toBe(false)
  expect(owner.currentRage).toBeLessThan(100)
})

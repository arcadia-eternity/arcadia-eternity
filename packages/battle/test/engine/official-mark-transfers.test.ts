import { patch } from 'jsondiffpatch'
import { expect, it } from 'vitest'
import {
  AddMarkContext,
  BattleMessageType,
  EffectContext,
  EffectTrigger,
  markSwitchConfig,
  removeMark,
  RemoveMarkContext,
  StackContext,
  StatTypeWithoutHp,
  StatLevelMarkInstanceImpl,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  addMark,
  defineNativeEffect,
  effectAuthoring,
  type BattleState,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { officialMark, petBattle } from './original-pet-battle'

it.each(['suppressed', 'removed', 'resumed', 'foreign'] as const)('追击在换场时检查原施加者和纹章状态 %s', state => {
  const { battle, owner, opponent } = petBattle(
    'pet_dilante',
    ['skill_ruodiangongji'],
    'mark_emblem_zhuiji',
    undefined,
    [],
    [
      { species: 'pet_dilan', skills: ['skill_paida'] },
      { species: 'pet_didilan', skills: ['skill_paida'] },
    ],
  )
  const emblem = owner.activePet.marks.find(mark => mark.baseId === 'mark_emblem_zhuiji')!
  const lead = opponent.activePet
  const reserve = opponent.team[1]!
  const actor = state === 'foreign' ? lead : owner.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0]!)
  emblem.isSuppressed = state === 'resumed'
  addMark(new AddMarkContext(event, lead, officialMark('mark_ruodianjihao'), 1))
  const weakness = lead.marks.find(mark => mark.baseId === 'mark_ruodianjihao')!
  expect(weakness.config.transferOnSwitch).toBe(false)
  expect(markSwitchConfig(battle, weakness).transferOnSwitch).toBe(state === 'suppressed' || state === 'removed')
  if (state === 'removed') removeMark(new RemoveMarkContext(event, emblem))
  else emblem.isSuppressed = state === 'suppressed'
  expect(markSwitchConfig(battle, weakness).transferOnSwitch).toBe(state === 'resumed')
  expect(weakness.toMessage().config?.transferOnSwitch).toBe(state === 'resumed')
  const change = new SwitchPetContext(new TurnContext(battle), opponent, reserve)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(weakness.owner).toBe(state === 'resumed' ? reserve : lead)
})

it.each([0, 1])('追击 transfers the speed penalty to a reserve with %i existing weakness stacks', existing => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_dilante',
    ['skill_ruodiangongji', 'skill_haixiaolianji'],
    'mark_emblem_zhuiji',
    undefined,
    [],
    [
      { species: 'pet_dilan', skills: ['skill_paida'] },
      { species: 'pet_didilan', skills: ['skill_paida'] },
    ],
  )
  const lead = opponent.activePet
  const reserve = opponent.team[1]!
  const leadSpeed = lead.actualStat.spe
  const reserveSpeed = reserve.actualStat.spe
  if (existing) {
    const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
    addMark(new AddMarkContext(event, reserve, officialMark('mark_ruodianjihao'), existing))
  }
  use('skill_ruodiangongji')
  expect(lead.actualStat.spe).toBe(leadSpeed - 25)
  const change = new SwitchPetContext(new TurnContext(battle), opponent, reserve)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(reserve.marks.find(mark => mark.baseId === 'mark_ruodianjihao')?.stack).toBe(existing + 1)
  expect(lead.actualStat.spe).toBe(leadSpeed)
  expect(reserve.actualStat.spe).toBe(reserveSpeed - 25 * (existing + 1))
  use('skill_haixiaolianji')
  expect(reserve.actualStat.spe).toBe(reserveSpeed)
})

it('分身术只转移不良状态，噩梦的命中惩罚留在原持有者身上', () => {
  const { battle, owner, opponent, use } = petBattle('pet_laao', ['skill_fenshenshu'])
  const source = owner.activePet
  const target = opponent.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source.skills[0]!)
  const accuracy = source.actualStat.accuracy
  const targetAccuracy = target.actualStat.accuracy
  addMark(new AddMarkContext(event, source, officialMark('mark_emeng')))
  addMark(new AddMarkContext(event, source, officialMark('mark_zhongdu')))
  expect(source.actualStat.accuracy).toBe(accuracy - 10)
  use('skill_fenshenshu')
  expect(source.marks.map(m => m.baseId)).toContain('mark_emeng')
  expect(source.marks.map(m => m.baseId)).not.toContain('mark_zhongdu')
  expect(target.marks.map(m => m.baseId)).toContain('mark_zhongdu')
  expect(target.marks.map(m => m.baseId)).not.toContain('mark_emeng')
  expect(source.actualStat.accuracy).toBe(accuracy - 10)
  expect(target.actualStat.accuracy).toBe(targetAccuracy)
})

it.each([
  ['mark_nishui', 'accuracy'],
  ['mark_shiming', 'accuracy'],
  ['mark_exin', 'accuracy'],
  ['mark_shaoshang', 'atk'],
  ['mark_dongshang', 'spa'],
] as const)('分身术 moves the %s penalty to the new holder', (id, stat) => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_laao',
    ['skill_fenshenshu', 'skill_relanglaixi'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_laao', skills: ['skill_relanglaixi'] }],
  )
  const source = owner.activePet
  const target = opponent.activePet
  const initial = source.actualStat[stat]
  expect(target.actualStat[stat]).toBe(initial)
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, source.skills[0]!)
  addMark(new AddMarkContext(event, source, officialMark(id)))
  const reduced = source.actualStat[stat]
  expect(reduced).toBeLessThan(initial)
  use('skill_fenshenshu')
  expect(target.marks.some(mark => mark.baseId === id)).toBe(true)
  expect(source.actualStat[stat]).toBe(initial)
  expect(target.actualStat[stat]).toBe(reduced)
  if (id === 'mark_shaoshang') {
    expect(source.skills[1]!.rage).toBe(0)
    expect(target.skills[0]!.rage).toBe(20)
  }
})

it.each([
  { holder: 'self', willHit: true, level: -1 },
  { holder: 'opponent', willHit: true, level: 0 },
  { holder: 'self', willHit: false, level: 0 },
] as const)('审判 checks the caster’s heart before a hit ($holder, hit=$willHit)', ({ holder, willHit, level }) => {
  const { battle, owner, opponent, use } = petBattle('pet_kaluote', ['skill_shenpan'])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0]!)
  addMark(new AddMarkContext(event, holder === 'self' ? owner.activePet : target, officialMark('mark_renzhezhixin')))
  use('skill_shenpan', owner, willHit)
  const stage = target.marks.find(
    (mark): mark is StatLevelMarkInstanceImpl => mark instanceof StatLevelMarkInstanceImpl && mark.statType === 'spd',
  )
  expect(stage?.level ?? 0).toBe(level)
})

for (const markId of ['mark_wuzhezhixin', 'mark_renzhezhixin']) {
  it.each([
    { case: 'merge', receiving: 1, expected: 4 },
    { case: 'capped merge', receiving: 3, expected: 5 },
    { case: 'direct move', receiving: 0, expected: 3 },
    { case: 'cancelled merge', receiving: 1, expected: 1 },
  ])(`${markId} awards the transfer stack after a hit ($case)`, ({ case: scenario, receiving, expected }) => {
    const { battle, owner, opponent, use } = petBattle('pet_dilan', ['skill_paida'])
    const attacker = owner.activePet
    const defender = opponent.activePet
    const skill = attacker.skills[0]!
    const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
    const base = officialMark(markId)
    const findMark = () => attacker.marks.find(mark => mark.baseId === markId)
    if (receiving) addMark(new AddMarkContext(event, attacker, base, receiving))
    const destination = findMark()
    addMark(new AddMarkContext(event, defender, base, 2))
    const incoming = defender.marks.find(mark => mark.baseId === markId)!
    const cancelled = scenario === 'cancelled merge'
    const observations: unknown[] = []
    skill.effects.push(
      defineNativeEffect({
        id: 'fixture/observe-heart-stack' as effectId,
        triggers: [EffectTrigger.OnStackBefore, EffectTrigger.OnStack],
        apply: ({ parent, trigger }) => {
          if (!(parent instanceof StackContext) || parent.incomingMark !== incoming) return
          observations.push([trigger, parent.existingMark.stack, parent.stacksAfter])
          if (cancelled) parent.available = false
        },
      }),
    )
    const view = {} as BattleState
    battle.registerListener(
      message => {
        patch(view, message.stateDelta)
        if (message.type !== BattleMessageType.MarkUpdate || message.data.mark.baseId !== markId) return
        const projected = view.players[0]?.team
          ?.find(pet => pet.id === attacker.id)
          ?.marks.find(mark => mark.baseId === markId)
        observations.push([message.type, message.data.mark.stack, projected?.stack])
      },
      { showAll: true },
    )

    use('skill_paida')

    const survivor = findMark()
    expect(survivor?.id).toBe((destination ?? incoming).id)
    expect(survivor?.stack).toBe(expected)
    expect(defender.marks.find(mark => mark.baseId === markId)?.id).toBe(cancelled ? incoming.id : undefined)
    if (cancelled) expect(incoming.stack).toBe(2)
    if (receiving) {
      expect(observations).toEqual([
        [EffectTrigger.OnStackBefore, receiving, receiving + 2],
        ...(cancelled
          ? []
          : [
              [EffectTrigger.OnStack, receiving + 2, receiving + 2],
              [BattleMessageType.MarkUpdate, expected, expected],
            ]),
      ])
    } else {
      expect(observations).toEqual([])
    }
  })
}

it('rejects a stat-stage operand before transferring any mark in a bonus batch', () => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_paida'])
  const source = owner.activePet
  const destination = opponent.activePet
  const skill = source.skills[0]!
  const turn = new TurnContext(battle)
  const event = new EffectContext(turn, EffectTrigger.TurnStart, skill)
  const heart = officialMark('mark_wuzhezhixin')
  addMark(new AddMarkContext(event, source, heart, 2))
  const normalMark = source.marks.find(mark => mark.baseId === heart.id)!
  addStatStage(event, source, StatTypeWithoutHp.atk, 1)
  const stageMark = [...source.getClearableStatStageMarks(undefined, StatTypeWithoutHp.atk)][0]!
  const { compileEffect, ops, selectFrom } = effectAuthoring
  const transfer = ops.transferMarks(selectFrom([normalMark, stageMark]).all(), { stackBonus: 1 })
  let error: unknown
  skill.effects.push(
    compileEffect({
      id: 'fixture/invalid-transfer-operand',
      triggers: [EffectTrigger.TurnStart],
      apply(ctx) {
        try {
          transfer(ctx, [destination])
        } catch (cause) {
          error = cause
        }
      },
    }),
  )

  battle.applyEffects(turn, EffectTrigger.TurnStart, skill)

  expect(normalMark.owner?.id).toBe(source.id)
  expect(normalMark.stack).toBe(2)
  expect(stageMark.owner?.id).toBe(source.id)
  expect(stageMark.stack).toBe(1)
  expect(error).toMatchObject({ message: expect.stringMatching(/stack bonus.*stat-stage/i) })
})

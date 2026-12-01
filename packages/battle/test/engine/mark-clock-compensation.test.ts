import {
  addMark,
  AddMarkContext,
  BaseMark,
  defineNativeEffect,
  EffectTrigger,
  UseSkillContext,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { BattleMessageType, type baseMarkId, type effectId, type MarkConfig } from '@arcadia-eternity/const'
import { expect, it, vi } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'
import { advanceDeferredTurn } from './deferred-scenario'

it.each([
  ['pet_yiluxin', 'skill_zhenjiabinglengjiang', 'mark_zhenshihuanxiang', 4, 'owner'],
  ['pet_baozhatou', 'skill_yigenfasi', 'mark_penti', 4, 'owner'],
  ['pet_baozhatou', 'skill_lianggenfasi', 'mark_qianglipenti', 4, 'owner'],
  ['pet_baozhatou', 'skill_sangenfasi', 'mark_chaojipenti', 4, 'owner'],
  ['pet_pipige', 'skill_jingshenshikong', 'mark_jingshenshikong', 4, 'owner'],
  ['pet_baduo', 'skill_fankangyishi', 'mark_badu_fankangyishi', 4, 'owner'],
  ['pet_juchuimogu', 'skill_pofangyiji', 'mark_pofang', 6, 'opponent'],
  ['pet_shahuangniao', 'skill_shahezhiguang', 'mark_shahezhili', 6, 'owner'],
] as const)('%s using %s applies %s for %i round boundaries on %s', (species, skill, id, duration, side) => {
  const { battle, owner, opponent, use } = petBattle(species, [skill])
  overrideApplication(owner, skill, id, { duration, durationClock: { kind: 'globalRound' } })
  use(skill)
  const holder = (side === 'owner' ? owner : opponent).activePet
  const mark = holder.marks.find(mark => mark.baseId === id)!
  expect(mark?.duration).toBe(duration)
  for (let remaining = duration - 1; remaining > 0; remaining--) {
    waitTurn(battle)
    expect(mark.duration).toBe(remaining)
    expect(mark.isActive).toBe(true)
  }
  waitTurn(battle)
  expect(mark.isActive).toBe(false)
  const successor =
    id === 'mark_chaojipenti' ? 'mark_qianglipenti' : id === 'mark_qianglipenti' ? 'mark_penti' : undefined
  if (successor) {
    expect(
      holder.marks.filter(mark => mark.config.mutexGroup === 'penti_marks').map(mark => [mark.baseId, mark.duration]),
    ).toEqual([[successor, 4]])
  }
})

const clocks = {
  global6: { duration: 6, durationClock: { kind: 'globalRound' } },
  global5: { duration: 5, durationClock: { kind: 'globalRound' } },
  petAction5: { duration: 5, durationClock: { kind: 'petAction', bind: 'owner' } },
} as const satisfies Record<string, Pick<MarkConfig, 'duration' | 'durationClock'>>

function overrideApplication(
  actor: Player,
  skillId: string,
  markId: string,
  clock: keyof typeof clocks | Pick<MarkConfig, 'duration' | 'durationClock'>,
) {
  const skill = actor.activePet.skills.find(skill => skill.baseId === skillId)!
  const { duration, durationClock } = typeof clock === 'string' ? clocks[clock] : clock
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/compensation/application-clock' as effectId,
      triggers: [EffectTrigger.OnBeforeAddMark],
      when: ctx => ctx.parent.baseMark.id === markId,
      apply: ({ parent }) => {
        parent.overrideConfig({ duration, durationClock })
        parent.setDuration(duration)
      },
    }),
  )
}

it.each([
  ['global6', false, false, [5, 4, 3, 2, 1, 0]],
  ['global6', true, true, [5, 4, 3, 2, 1, 0]],
  ['global5', false, false, [4, 3, 2, 1, 0]],
  ['global5', true, true, [4, 3, 2, 1, 0]],
  ['petAction5', false, false, [4, 3, 2, 1, 0]],
  ['petAction5', false, true, [4, 3, 2, 1, 0]],
  ['petAction5', true, false, [4, 3, 2, 1, 0]],
  ['petAction5', true, true, [4, 3, 2, 1, 0]],
] as const)(
  'reads 破防 with %s, target first on cast=%s and on follow-ups=%s',
  (clock, targetFirstOnCast, targetFirstOnRead, expected) => {
    const cast = 'skill_pofangyiji'
    const reader = 'skill_suishituji'
    const { battle, owner, opponent, use } = petBattle('pet_juchuimogu', [cast, reader])
    overrideApplication(owner, cast, 'mark_pofang', clock)
    const target = opponent.activePet
    const targetAttempt = () => use('skill_paida', opponent, false)
    const baselinePower = use(reader, owner, false).power
    if (targetFirstOnCast) targetAttempt()
    const application = use(cast)
    expect(application.actualTarget).toBe(target)
    expect(application.damageSummary?.totalHpLoss).toBeGreaterThan(0)
    const mark = target.marks.find(mark => mark.baseId === 'mark_pofang')!
    expect(mark?.duration).toBe(clocks[clock].duration)
    expect(mark?.config.durationClock).toEqual(clocks[clock].durationClock)
    expect(use(reader, owner, false).power).toBe(baselinePower + 20 * clocks[clock].duration)
    if (!targetFirstOnCast) targetAttempt()
    waitTurn(battle)

    for (const [index, remaining] of expected.entries()) {
      if (targetFirstOnRead) targetAttempt()
      expect(mark.isActive, `R${index + 1} at read`).toBe(remaining > 0)
      if (remaining) expect(mark.duration).toBe(remaining)
      const followUp = use(reader, owner, false)
      expect(followUp.actualTarget).toBe(target)
      expect(followUp.power, `R${index + 1} payoff`).toBe(baselinePower + 20 * remaining)
      if (!targetFirstOnRead) targetAttempt()
      waitTurn(battle)
      if (remaining === 1) expect(mark.isActive).toBe(false)
    }
  },
)

const shaheReaders = ['skill_shachenfengbao', 'skill_shazhihaixiao', 'skill_zhimingshamo'] as const
const shaheWindows = [
  ['global6', false, [5, 4, 3, 2, 1, 0]],
  ['global6', true, [5, 4, 3, 2, 1, 0]],
  ['global5', false, [4, 3, 2, 1, 0]],
  ['global5', true, [4, 3, 2, 1, 0]],
  ['petAction5', false, [4, 3, 2, 1, 0]],
  ['petAction5', true, [4, 3, 2, 1, 0]],
] as const

it.each(shaheReaders.flatMap(reader => shaheWindows.map(window => [reader, ...window] as const)))(
  '%s reads 沙鹤之力 with %s and extra R0 attempt=%s',
  (reader, clock, extraAttempt, expected) => {
    const cast = 'skill_shahezhiguang'
    const { battle, owner, opponent, use } = petBattle('pet_shahuangniao', [cast, reader])
    overrideApplication(owner, cast, 'mark_shahezhili', clock)
    const baseline = use(reader, owner, false)
    const application = use(cast)
    expect(application.damageSummary?.totalHpLoss).toBeGreaterThan(0)
    const mark = owner.activePet.marks.find(mark => mark.baseId === 'mark_shahezhili')!
    expect(mark?.duration).toBe(clocks[clock].duration)
    expect(mark?.config.durationClock).toEqual(clocks[clock].durationClock)
    const addAccuracy = vi.spyOn(UseSkillContext.prototype, 'addAccuracy')
    const addCritRate = vi.spyOn(UseSkillContext.prototype, 'addCritRate')
    try {
      function read(remaining: number, round: number) {
        expect(mark.isActive, `R${round} at read`).toBe(remaining > 0)
        if (remaining) expect(mark.duration).toBe(remaining)
        addAccuracy.mockClear()
        addCritRate.mockClear()
        const attempt = use(reader, owner, false)
        expect(attempt.actualTarget).toBe(opponent.activePet)
        if (reader === 'skill_shachenfengbao') {
          expect(attempt.multihitResult, `R${round} hits`).toBe(remaining || baseline.multihitResult)
        } else if (reader === 'skill_shazhihaixiao') {
          expect(addAccuracy.mock.calls).toEqual(remaining ? [[25 * remaining]] : [])
          expect(attempt.accuracy, `R${round} accuracy`).toBe(Math.min(100, baseline.accuracy + 25 * remaining))
        } else {
          expect(addCritRate.mock.calls).toEqual(remaining ? [[25 * remaining]] : [])
          expect(attempt.critRate, `R${round} crit rate`).toBe(Math.min(100, baseline.critRate + 25 * remaining))
        }
      }
      if (extraAttempt) read(clocks[clock].duration, 0)
      waitTurn(battle)
      for (const [index, remaining] of expected.entries()) {
        read(remaining, index + 1)
        waitTurn(battle)
        if (remaining === 1) expect(mark.isActive).toBe(false)
      }
    } finally {
      addAccuracy.mockRestore()
      addCritRate.mockRestore()
    }
  },
)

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
  expect(owner.activePet.marks.some(mark => mark.baseId === resistanceMark)).toBe(false)
  const cast = use(resistanceSkill, owner, willHit)
  expect(cast.hitResult).toBe(willHit)
  expect(gains).toEqual(willHit ? [10] : [])
  expect(owner.activePet.marks.find(mark => mark.baseId === resistanceMark)?.duration).toBe(4)
})

it('adds four rounds when recasting 反抗意识 with three remaining', () => {
  const { battle, owner, use } = petBattle('pet_baduo', [resistanceSkill])
  use(resistanceSkill)
  const mark = owner.activePet.marks.find(mark => mark.baseId === resistanceMark)!
  expect(mark?.duration).toBe(4)
  waitTurn(battle)
  expect(mark.duration).toBe(3)
  use(resistanceSkill)
  expect(owner.activePet.marks.find(mark => mark.baseId === resistanceMark)).toBe(mark)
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
    const mark = holder.marks.find(mark => ids.some(id => id === mark.baseId))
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
  const flame = owner.activePet.marks.find(mark => mark.baseId === 'mark_yanhuo')!
  expect(flame?.duration).toBe(duration)
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_huoxing')).toBe(false)
  if (spark) {
    waitTurn(battle)
    use('skill_yanhuo')
    expect(flame.duration).toBe(duration - 1)
  }
})

it.each([1, 3])('uses live seed stacks (%i) to write a bleed duration', stacks => {
  const { battle, owner, opponent, use } = petBattle('pet_laaoye', ['skill_zhongzinengliang', 'skill_lirendaoye'])
  use('skill_zhongzinengliang')
  const seeds = owner.activePet.marks.find(mark => mark.baseId === 'mark_zhongzinengliang')!
  expect(seeds.stack).toBe(4)
  for (let index = 4; index > stacks; index--) {
    use('skill_paida', opponent)
    owner.activePet.currentHp = owner.activePet.stat.maxHp
  }
  expect(seeds.stack).toBe(stacks)
  use('skill_lirendaoye')
  const mark = opponent.activePet.marks.find(mark => mark.baseId === 'mark_liuxie')
  expect(mark?.duration).toBe(stacks + 3)
  waitTurn(battle)
  expect(mark?.duration).toBe(stacks + 2)
})

it.each([4, 6])('compares a %s-round self buff to the paired action-clock value', duration => {
  const { battle, owner } = petBattle('pet_dilan', ['skill_paida'])
  const pet = owner.activePet
  const skill = pet.skills[0]!
  const defaults = new BaseMark('compensation/defaults' as baseMarkId, []).config
  const legacy = new BaseMark('compensation/legacy' as baseMarkId, [], { ...defaults, persistent: false, duration })
  const action = new BaseMark('compensation/action' as baseMarkId, [], {
    ...defaults,
    persistent: false,
    duration: duration - 1,
    durationClock: { kind: 'petAction', bind: 'owner' },
  })
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/compensation/place-during-window' as effectId,
      triggers: [EffectTrigger.SkillUseEnd],
      apply: ctx => {
        addMark(new AddMarkContext(ctx, pet, legacy))
        addMark(new AddMarkContext(ctx, pet, action))
      },
    }),
  )
  advanceDeferredTurn(battle, 'cast')
  const [roundMark, actionMark] = [legacy, action].map(base => pet.marks.find(mark => mark.baseId === base.id)!)
  for (let remaining = duration - 1; remaining > 1; remaining--) {
    expect([roundMark.duration, actionMark.duration]).toEqual([remaining, remaining])
    waitTurn(battle)
  }
  expect([roundMark.duration, actionMark.duration]).toEqual([1, 1])
  waitTurn(battle)
  expect([roundMark.isActive, actionMark.isActive]).toEqual([false, false])
})

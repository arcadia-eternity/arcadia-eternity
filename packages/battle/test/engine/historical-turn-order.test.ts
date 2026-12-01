import {
  AttackTargetOpinion,
  BattleMessageType,
  Category,
  defineNativeEffect,
  EffectTrigger,
  setGlobalLogger,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { makeScenario } from './scenario'
const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const b of battles.splice(0)) await b.cleanup()
})
function fixture() {
  const f = makeScenario(241)
  battles.push(f.battle)
  for (const p of [...f.a.team, ...f.b.team]) {
    p.marks.splice(0)
    for (const s of p.skills) s.effects.splice(0)
  }
  const turn = new TurnContext(f.battle)
  const skill = f.a.activePet.skills[0]
  const use = new UseSkillContext(turn, f.a, f.a.activePet, AttackTargetOpinion.opponent, skill)
  return { ...f, turn, skill, use }
}

it.each([EffectTrigger.BeforeSort, EffectTrigger.BeforeUseSkillCheck, EffectTrigger.AfterUseSkillCheck] as const)(
  'keeps the target selected at %s for accuracy and both hits',
  trigger => {
    const { battle, a, b, skill, use } = fixture()
    const original = b.activePet
    const incoming = b.team[1]
    a.activePet.attributeSystem.updateBaseValue('evasion', 43)
    use.category = Category.Physical
    use.power = 1
    use.multihit = 2
    use.rage = 0
    const before: Array<string | undefined> = []
    const hits: string[] = []
    const evasion: number[] = []
    skill.effects.push(
      defineNativeEffect({
        id: 'fixture/retarget' as effectId,
        triggers: [trigger, EffectTrigger.BeforeMultiHit],
        apply(ctx) {
          if (ctx.trigger === EffectTrigger.BeforeMultiHit) evasion.push(ctx.parent.evasion)
          else {
            before.push(ctx.parent.actualTarget?.id)
            ctx.parent.setActualTarget(a.activePet)
          }
        },
      }),
    )
    battle.registerListener(message => {
      if (message.type === BattleMessageType.Damage) hits.push(message.data.target)
    })
    battle.applyEffects(use, EffectTrigger.BeforeSort)
    battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(use.parent, b, incoming)))
    battle.phaseManager.run(new SkillPhase(use))
    expect(before).toEqual([trigger === EffectTrigger.BeforeSort ? undefined : incoming.id])
    expect(evasion).toEqual([43])
    expect(hits).toEqual([a.activePet.id, a.activePet.id])
    expect(original.currentHp).toBe(original.stat.maxHp)
    expect(incoming.currentHp).toBe(incoming.stat.maxHp)
  },
)

for (const denied of [false, true])
  it(`direct skill phase records its attempt before hooks, denied=${denied}`, () => {
    const f = fixture()
    f.use.available = !denied
    f.use.rage = 0
    const observed: boolean[] = []
    f.skill.effects.push(
      defineNativeEffect({
        id: 'fixture/direct-skill-attempt' as effectId,
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        apply(ctx) {
          observed.push(f.turn.appledContexts[0] === ctx.parent)
        },
      }),
    )
    const phase = new SkillPhase(f.use)
    phase.initialize()
    phase.execute()
    expect(observed).toEqual([true])
    expect(f.turn.appledContexts).toEqual([f.use])
  })
it('direct switch phase records its context before outgoing effects', () => {
  const f = fixture()
  const context = new SwitchPetContext(f.turn, f.a, f.a.team[1])
  const observed: boolean[] = []
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/direct-switch-attempt' as effectId,
      triggers: [EffectTrigger.OnSwitchOut],
      apply(ctx) {
        observed.push(f.turn.appledContexts[0] === ctx.parent)
      },
    }),
  )
  const phase = new SwitchPetPhase(context)
  phase.initialize()
  phase.execute()
  expect(observed).toEqual([true])
  expect(f.turn.appledContexts).toEqual([context])
})

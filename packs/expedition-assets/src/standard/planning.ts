import {
  baseRageAfterSwitch,
  type DecisionAction,
  type DecisionContext,
  type DetermineSelectionsContext,
} from '@arcadia-eternity/battle/engine'
import { BattlePhase } from '@arcadia-eternity/const'

// Use only the last public opponent's level and HP scale. An empty element has
// neutral matchups in both directions. Never look up a prospective replacement.
export function unknownTarget(level: number, maxHp: number) {
  return { level, currentHp: maxHp, maxHp, marks: [], element: '', elements: undefined, isUnknown: true }
}

export function planningContext(ctx: DecisionContext): DecisionContext {
  const foe = ctx.opponent.active
  if (ctx.window !== 'switch-skill' || foe.currentHp > 0) return ctx
  return {
    ...ctx,
    opponent: {
      ...ctx.opponent,
      rage: baseRageAfterSwitch(ctx.opponent.rage),
      active: { ...foe, ...unknownTarget(foe.level, foe.maxHp), skills: undefined, stats: undefined },
    },
    skill(action) {
      const skill = ctx.skill(action)
      if (!skill) return
      // The engine computed target-dependent conditions against the fallen pet.
      const operations =
        skill.target === 'self' ? skill.operations : skill.operations.map(op => ({ ...op, healthMatch: undefined }))
      return { ...skill, effectiveness: 1, operations }
    },
  }
}

// A joint action belongs to its own fighter and uses the rage left after that switch.
export function actorContext(ctx: DecisionContext, action: DecisionAction): DecisionContext {
  if (action.type !== 'switch-skill' || action.pet === ctx.self.active.id) return ctx
  const active = ctx.self.team.find(p => p.id === action.pet)!
  return { ...ctx, self: { ...ctx.self, active, activePet: active.id, rage: action.rage ?? ctx.self.rage } }
}

// Solo bosses stay in. During joint selection their affordable skills are added
// by the engine just after this hook. After reveal the hook only validates locks.
export function planningSkills(options: DetermineSelectionsContext) {
  const { battle, player } = options
  if (battle.lockedSwitchSkills) return
  if (battle.currentPhase === BattlePhase.SwitchPhase && battle.simultaneousSwitchSkills)
    return player.getAvailableSkills().map(option => battle.getSkillByID(option.skill))
  const disabled = options.disabledOptions
  return options.options.flatMap(option =>
    option.type === 'use-skill' && !disabled.includes(option) ? [battle.getSkillByID(option.skill)] : [],
  )
}

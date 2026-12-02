import { contexts, ops, type Condition, type EffectTrigger } from '@arcadia-eternity/battle/authoring'
import { afterSkillCheck } from './skill-events'

type Requirement = Condition<EffectTrigger.AfterUseSkillCheck>

export function multiplySkillPower(factor: Parameters<typeof ops.amplifyPower>[0], ...requirements: Requirement[]) {
  return afterSkillCheck(contexts.skillUse.apply(ops.amplifyPower(factor)), ...requirements)
}

export function addSkillPower(amount: Parameters<typeof ops.addPower>[0], ...requirements: Requirement[]) {
  return afterSkillCheck(contexts.skillUse.apply(ops.addPower(amount)), ...requirements)
}

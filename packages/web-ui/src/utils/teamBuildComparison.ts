import { canonical } from '@arcadia-eternity/local-profile'
import {
  canUseEnhancementStage,
  floorNonnegativeBattleInteger,
  scaledIndividualValues,
  resolveEnvironmentMechanics,
  trainingStatSteps,
} from '@arcadia-eternity/const'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import type { useGameDataStore } from '@/stores/gameData'

export const statNames = { hp: '体力', atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' } as const
export type StatKey = keyof typeof statNames
export const statList = Object.keys(statNames) as StatKey[]

export function buildStatSteps(
  pet: PetSchemaType | null,
  game: Pick<ReturnType<typeof useGameDataStore>, 'getSpecies' | 'getNature' | 'getEnhancement' | 'rules'>,
  keys: readonly StatKey[] = statList,
) {
  const stats: Partial<Record<StatKey, { total: number; steps?: ReturnType<typeof trainingStatSteps> }>> = {}
  if (!pet) return stats
  if (pet.maxHp !== undefined && keys.includes('hp')) stats.hp = { total: floorNonnegativeBattleInteger(pet.maxHp) }
  const species = game.getSpecies(pet.species)
  const nature = game.getNature(pet.nature)
  const policy = game.rules?.mechanics?.enhancement
  const stageId = policy?.mode === 'active' ? pet.enhancement : undefined
  const stage = stageId ? game.getEnhancement(stageId) : undefined
  if (!species || !nature || (stageId && !stage)) return stats
  const active = stage && canUseEnhancementStage(policy, species, pet.level, stage)
  const ivs = scaledIndividualValues(pet, resolveEnvironmentMechanics(game.rules).individualValues.max)
  for (const stat of keys) {
    if (stats[stat]) continue
    const steps = trainingStatSteps(
      stat,
      species.baseStats[stat],
      pet.level,
      ivs[stat],
      pet.evs[stat],
      nature.multipliers[stat],
      active ? stage.bonus[stat] : 0,
    )
    stats[stat] = { total: steps.total, steps }
  }
  return stats
}

const labels = {
  species: '种族',
  name: '名称',
  gender: '性别',
  height: '身高',
  weight: '体重',
  nature: '性格',
  skills: '技能',
  ivs: '个体值',
  evs: '学习力',
  ability: '特性',
  emblem: '纹章',
  enhancement: '强化阶段',
  inheritedSkill: '遗传技能',
}
type BuildField = keyof typeof labels
type FormatField = (field: BuildField, value: string) => string

export function buildDifferences(before: PetSchemaType, after: PetSchemaType, format: FormatField) {
  const changes: { label: string; before: string; after: string }[] = []
  for (const key of Object.keys(labels) as BuildField[]) {
    if (key === 'ivs' || key === 'evs') {
      for (const stat of statList) {
        if (before[key][stat] !== after[key][stat])
          changes.push({
            label: statNames[stat] + labels[key],
            before: String(before[key][stat]),
            after: String(after[key][stat]),
          })
      }
    } else if (canonical(before[key]) !== canonical(after[key])) {
      const display = (value: unknown) =>
        Array.isArray(value) ? value.map(id => format(key, id)).join('、') || '无' : format(key, String(value ?? '无'))
      changes.push({ label: labels[key], before: display(before[key]), after: display(after[key]) })
    }
  }
  return changes
}

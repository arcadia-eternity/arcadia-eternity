import { StatType, type StatOutBattle } from './const'
import { BattleDecimal } from './battleInteger'

export const trainingLimits = Object.freeze({ level: 100, effort: 255, effortTotal: 510, effortStep: 4 })

export function individualValueSpread(value: number): StatOutBattle {
  return { hp: value, atk: value, def: value, spa: value, spd: value, spe: value }
}

/** Each stat keeps the scale on which it was entered. Unannotated team files use literal IVs. */
function scaleIndividualValue(value: number, sourceMax: number | undefined, targetMax: number): number {
  if (sourceMax === undefined || sourceMax === targetMax || value > sourceMax) return value
  return sourceMax === 0 ? 0 : Math.round((value * targetMax) / sourceMax)
}

export function scaledIndividualValues(
  pet: { ivs: StatOutBattle; ivMax?: StatOutBattle },
  targetMax: number,
): StatOutBattle {
  const values = { ...pet.ivs }
  for (const stat of Object.values(StatType))
    values[stat] = scaleIndividualValue(pet.ivs[stat], pet.ivMax?.[stat], targetMax)
  return values
}

/** Unmodified training stat, finalized after nature and the enhancement bonus. */
export function trainingStat(
  stat: `${keyof StatOutBattle}`,
  base: number,
  level: number,
  iv: number,
  ev: number,
  natureMultiplier: number,
  stageBonus = 0,
): number {
  return trainingStatSteps(stat, base, level, iv, ev, natureMultiplier, stageBonus).total
}

export function trainingStatSteps(
  stat: `${keyof StatOutBattle}`,
  base: number,
  level: number,
  iv: number,
  ev: number,
  natureMultiplier: number,
  stageBonus = 0,
) {
  const decimalLevel = BattleDecimal.fromNumber(level)
  const effort = BattleDecimal.fromNumber(ev).multiply(quarter).floor()
  const scaled = BattleDecimal.fromNumber(base)
    .multiply(two)
    .add(BattleDecimal.fromNumber(iv))
    .add(BattleDecimal.fromInteger(effort))
    .multiply(decimalLevel)
    .multiply(hundredth)
    .floor()
  const bonus = stat === 'hp' ? decimalLevel.add(ten) : five
  const trained = BattleDecimal.fromInteger(scaled).add(bonus).multiply(BattleDecimal.fromNumber(natureMultiplier))
  const levelBonus = bonus.toNumber()
  const afterNature = trained.toNumber()
  const total = Math.max(0, trained.add(BattleDecimal.fromNumber(stageBonus)).floorToSafeInteger())
  return {
    effort: Number(effort),
    scaled: Number(scaled),
    levelBonus,
    natureMultiplier,
    afterNature,
    stageBonus,
    total,
  }
}

const quarter = BattleDecimal.fromNumber(1 / trainingLimits.effortStep)
const two = BattleDecimal.fromNumber(2)
const hundredth = BattleDecimal.fromNumber(0.01)
const five = BattleDecimal.fromNumber(5)
const ten = BattleDecimal.fromNumber(10)

export interface EnhancementStage {
  id: string
  name?: string
  branch: string
  bonus: StatOutBattle
}

export function readEnhancementStages(input: readonly unknown[] = []): EnhancementStage[] {
  if (!Array.isArray(input) || input.length > 10000) throw new Error('INVALID_ENHANCEMENT_CATALOG')
  const ids = new Set<string>()
  return input.map(row => {
    const stage = row as Partial<EnhancementStage> | null
    if (
      !stage ||
      typeof stage.id !== 'string' ||
      !/^[\w.:/-]{1,256}$/.test(stage.id) ||
      ids.has(stage.id) ||
      (stage.name !== undefined && (typeof stage.name !== 'string' || !stage.name.trim())) ||
      typeof stage.branch !== 'string' ||
      !stage.branch.trim() ||
      !stage.bonus ||
      Object.keys(stage.bonus).length !== 6 ||
      Object.values(StatType).some(stat => !Number.isSafeInteger(stage.bonus?.[stat]) || stage.bonus![stat] < 0)
    )
      throw new Error('INVALID_ENHANCEMENT_STAGE: ' + stage?.id)
    ids.add(stage.id)
    return {
      id: stage.id,
      ...(stage.name !== undefined && { name: stage.name }),
      branch: stage.branch,
      bonus: { ...stage.bonus },
    }
  })
}

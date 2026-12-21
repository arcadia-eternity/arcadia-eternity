import { Gender, maxEquippedSkills, trainingLimits, skinIdPattern } from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const StatOutBattleEVSSchema = z.object({
  hp: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
  atk: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
  def: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
  spa: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
  spd: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
  spe: z.number().int().nonnegative().min(0).max(trainingLimits.effort),
})

const StatOutBattleIVSSchema = z.object({
  hp: z.number().int().nonnegative().min(0).max(120),
  atk: z.number().int().nonnegative().min(0).max(120),
  def: z.number().int().nonnegative().min(0).max(120),
  spa: z.number().int().nonnegative().min(0).max(120),
  spd: z.number().int().nonnegative().min(0).max(120),
  spe: z.number().int().nonnegative().min(0).max(120),
})

export const PetSchema = z.object({
  name: z.string().min(1),
  skinId: z.string().max(257).regex(skinIdPattern).optional().catch(undefined),
  id: z
    .string()
    .nanoid()
    .default(() => nanoid()),
  species: z.string().min(1), //种族的稳定内容 ID，由当前内容目录解析
  level: z.number().int().min(1).max(trainingLimits.level),
  evs: StatOutBattleEVSSchema.refine(
    evs => Object.values(evs).reduce((a, b) => a + b, 0) <= trainingLimits.effortTotal,
    '学习力总和不能超过' + trainingLimits.effortTotal,
  ),
  ivs: StatOutBattleIVSSchema,
  ivMax: StatOutBattleIVSSchema.optional(),
  nature: z.string().min(1).max(256),
  gender: z.nativeEnum(Gender).optional(),
  height: z.number().optional(),
  weight: z.number().optional(),
  enhancement: z.string().min(1).max(256).optional(),
  inheritedSkill: z.string().min(1).max(256).optional(),
  skills: z.array(z.string()).min(0).max(maxEquippedSkills),
  maxHp: z.number().int().positive().optional(),
  ability: z.string().optional(),
  emblem: z.string().optional(),
})

// Only selected by the battle host for a trusted encounter controller.
export const EncounterPetSchema = PetSchema.extend({ skills: z.array(z.string()) })

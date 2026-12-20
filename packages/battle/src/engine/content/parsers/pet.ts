import { assignSkin } from '../../pet-appearance'
import { BaseMark, Pet, type Species } from '../../index'
import {
  Gender,
  scaledIndividualValues,
  type baseMarkId,
  type baseSkillId,
  type petId,
  type speciesId,
} from '@arcadia-eternity/const'
import { PetSchema } from '../schema/pet'
import { nanoid } from 'nanoid'
import { fromZodError } from 'zod-validation-error'
import { ZodError } from 'zod'
import type { PrototypeLookup } from '../prototype-lookup'

export class PetParser {
  static parse(
    rawData: unknown,
    repository: Pick<PrototypeLookup, 'getSpecies' | 'getSkill' | 'getMark' | 'getNature' | 'getEnhancement'>,
    individualValueMax = 31,
    scriptedLevel?: import('../../controller').BattlePolicy['scriptedLevel'],
  ): Pet {
    let validated: ReturnType<typeof PetSchema.parse>
    try {
      validated = PetSchema.parse(rawData)
    } catch (error) {
      if (error instanceof ZodError) {
        const validationError = fromZodError(error, {
          prefix: '[PetParser] 精灵数据验证失败',
          prefixSeparator: ': ',
          issueSeparator: '; ',
        })
        throw new Error(validationError.message, { cause: error })
      }
      throw error
    }
    const uid = validated.id ?? nanoid()

    let species: Species
    try {
      species = repository.getSpecies(validated.species as speciesId)
    } catch (e) {
      throw new Error(
        `[PetParser] 精灵 '${validated.name}' 的种族 '${validated.species}' 加载失败: ${(e as Error).message}`,
        { cause: e },
      )
    }

    const skills = validated.skills.map((skillId, index) => {
      try {
        return repository.getSkill(skillId as baseSkillId)
      } catch (e) {
        throw new Error(
          `[PetParser] 精灵 '${validated.name}' 的第 ${index + 1} 个技能 '${skillId}' 加载失败: ${(e as Error).message}`,
          { cause: e },
        )
      }
    })

    let ability: BaseMark | undefined
    if (validated.ability) {
      try {
        ability = repository.getMark(validated.ability as baseMarkId)
      } catch (e) {
        throw new Error(
          `[PetParser] 精灵 '${validated.name}' 的特性 '${validated.ability}' 加载失败: ${(e as Error).message}`,
          { cause: e },
        )
      }
    } else if (species.ability && species.ability[0]) ability = species.ability[0]

    let emblem: BaseMark | undefined
    if (validated.emblem) {
      try {
        emblem = repository.getMark(validated.emblem as baseMarkId)
      } catch (e) {
        throw new Error(
          `[PetParser] 精灵 '${validated.name}' 的纹章 '${validated.emblem}' 加载失败: ${(e as Error).message}`,
          { cause: e },
        )
      }
    }

    let gender: Gender
    if (!species.genderRatio) gender = Gender.NoGender
    else if (species.genderRatio[0] != 0) gender = Gender.Female
    else gender = Gender.Male

    const stage = validated.enhancement ? repository.getEnhancement?.(validated.enhancement) : undefined
    if (validated.enhancement && !stage) throw new Error('Unknown enhancement: ' + validated.enhancement)
    const level = scriptedLevel?.species === validated.species ? scriptedLevel.level : validated.level
    if (!Number.isSafeInteger(level) || level < 1) throw Error('Invalid scripted level')
    return assignSkin(
      new Pet(
        validated.name,
        uid as petId,
        species,
        level,
        validated.evs,
        scaledIndividualValues(validated, individualValueMax),
        validated.nature,
        skills,
        ability,
        emblem,
        validated.weight ?? species.weightRange[1],
        validated.height ?? species.heightRange[1],
        validated.gender ?? gender,
        validated.maxHp,
        repository.getNature?.(validated.nature).multipliers,
        stage?.bonus,
      ),
      validated.skinId,
    )
  }
}

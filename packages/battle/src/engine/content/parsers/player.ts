import { Player } from '../../player'
import type { BattlePolicy } from '../../controller'
import { PlayerSchema, playerSchemaFor } from '../schema/player'
import { nanoid } from 'nanoid'
import { PetParser } from './pet'
import type { playerId } from '@arcadia-eternity/const'
import { fromZodError } from 'zod-validation-error'
import { ZodError } from 'zod'
import type { PrototypeLookup } from '../prototype-lookup'

export class PlayerParser {
  static parse(
    rawData: unknown,
    repository: Pick<PrototypeLookup, 'getSpecies' | 'getSkill' | 'getMark' | 'getNature' | 'getEnhancement'>,
    options: { controller?: BattlePolicy; alliedPet?: string; individualValueMax?: number } = {},
  ): Player {
    let validated: ReturnType<typeof PlayerSchema.parse>
    try {
      validated = playerSchemaFor(options.controller, options.alliedPet).parse(rawData)
    } catch (error) {
      if (error instanceof ZodError) {
        const validationError = fromZodError(error, {
          prefix: '[PlayerParser] 玩家数据验证失败',
          prefixSeparator: ': ',
          issueSeparator: '; ',
        })
        throw new Error(validationError.message, { cause: error })
      }
      throw error
    }
    const id = validated.id ?? nanoid()

    const pets = validated.team.map((pet, index) => {
      try {
        return PetParser.parse(
          pet,
          repository,
          options.individualValueMax,
          options.controller?.scriptedLevel,
          options.controller?.skillSlots,
        )
      } catch (e) {
        throw new Error(
          `[PlayerParser] 玩家 '${validated.name}' 的第 ${index + 1} 只精灵解析失败: ${(e as Error).message}`,
          { cause: e },
        )
      }
    })

    const player = new Player(validated.name, id as playerId, pets)
    if (options.controller) player.controller = options.controller
    return player
  }
}

import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { parseWithErrors } from '../src/utils'
import { validateMark } from '../src/mark'
import { PlayerSelectionSchema } from '../src/selection'
import { SkillSchema } from '../src/skill'
import { SpeciesSchema } from '../src/species'

describe('parseWithErrors', () => {
  test('accepts proxy input and validates normally', () => {
    const schema = z.strictObject({ type: z.literal('use-skill'), player: z.string(), skill: z.string() })

    const proxyInput = new Proxy(
      {
        type: 'use-skill',
        player: 'player_1',
        skill: 'skill_1',
        extra: 'removed',
      },
      {},
    )

    const parsed = parseWithErrors(schema, proxyInput)
    expect(parsed).toEqual({
      type: 'use-skill',
      player: 'player_1',
      skill: 'skill_1',
    })
    expect(proxyInput.extra).toBe('removed')
  })

  test('adds fresh defaults and preserves historical nested coercion', () => {
    const source = { id: 12, baseStats: { hp: '123.5', ignored: 1 }, heightRange: ['5', '10', '99'] }
    const species = parseWithErrors(SpeciesSchema, source)
    expect(species).toMatchObject({
      id: '12',
      num: 0,
      element: 'Normal',
      baseStats: { hp: 123.5, atk: 100, spa: 100, def: 100, spd: 100, spe: 100 },
      heightRange: [5, 10],
      genderRatio: [50, 50],
    })
    expect(species.baseStats).not.toHaveProperty('ignored')
    expect(source.heightRange).toEqual(['5', '10', '99'])
    if (Array.isArray(species.genderRatio)) species.genderRatio.push(99)
    expect(parseWithErrors(SpeciesSchema, { id: 'fresh' }).genderRatio).toEqual([50, 50])
    expect(parseWithErrors(SpeciesSchema, { id: 'partial', heightRange: ['5'] }).heightRange).toEqual([5, 20])

    expect(
      parseWithErrors(SkillSchema, {
        id: 'skill',
        power: '3.8',
        rage: true,
        sureHit: 'FALSE',
        multihit: ['2', '4'],
        tags: 'tag',
      }),
    ).toMatchObject({
      power: 3,
      rage: 1,
      sureHit: false,
      multihit: [2, 4],
      tags: ['tag'],
      effect: [],
      priority: 0,
      target: 'opponent',
    })
  })

  test('cleans legacy mark config and rejects extras in invalid union branches', () => {
    expect(validateMark({ id: 'mark', config: { duration: '2', obsolete: true } })).toMatchObject({
      config: { duration: 2, persistent: true },
      tags: [],
      effect: [],
    })
    expect(validateMark({ id: 'mark', config: { obsolete: true } }).config).not.toHaveProperty('obsolete')
    expect(() => parseWithErrors(PlayerSelectionSchema, { type: 'do-nothing', player: 'player', extra: true })).toThrow(
      'Validation failed: : Expected union value',
    )
  })

  test('reports validation failures with escaped JSON pointer paths', () => {
    const schema = z.record(z.string(), z.object({ value: z.number() }))
    expect(() => parseWithErrors(schema, { 'a/b~c': { value: 'invalid' } })).toThrow(
      'Validation failed: /a~1b~0c/value: Expected number',
    )
    expect(() => parseWithErrors(SkillSchema, {})).toThrow(
      'Validation failed: /id: Expected required property; /id: Expected string',
    )
  })
})

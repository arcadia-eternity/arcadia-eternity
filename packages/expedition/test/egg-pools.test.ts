import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readEggPools } from '../src/standard/eggPools'

const source = readFileSync(new URL('../egg-pools.yaml', import.meta.url), 'utf8')

it('uses the special egg tier for all three trainer partners', () => {
  const pools = readEggPools(source)
  for (const starter of ['pet_dilan', 'pet_xiuxiu', 'pet_laao'])
    expect(pools.take(starter)).toEqual({ tier: 'special', weight: 1, candy: 5 })
})

it('keeps the racing dragons in epic and gates each trial beast individually', () => {
  const pools = readEggPools(source)
  for (const starter of ['leike', 'yingfei', 'masha', 'lanbo', 'shajie', 'lafa'])
    expect(pools.take('pet_' + starter)).toMatchObject({ tier: 'epic' })
  expect(pools.take('northern-spirit-beasts-community:pet_mulingshou')).toMatchObject({
    tier: 'legendary',
    requiresCollection: true,
  })
  for (const starter of ['pet_kate', 'pet_kaluo'])
    expect(pools.take(starter)).toEqual({ tier: 'epic', weight: 1, candy: 5 })
  for (const starter of [
    'pet_leiyi',
    'pet_kaisa',
    'pet_sadan',
    'joseph-community:pet_yuese',
    'expedition-phantom:pet_yinglingdehuanshi',
  ])
    expect(pools.take(starter)).toMatchObject({ tier: 'legendary', requiresCollection: true })
  for (const starter of [
    'pet_ailu',
    'pet_aixi',
    'pet_linna',
    'pet_naipu',
    ...['momo', 'buli', 'lili', 'taina', 'aier', 'hanni', 'yili'].map(id => 'seven-purgatories-community:pet_' + id),
  ])
    expect(pools.take(starter)).toMatchObject({ tier: 'epic', requiresCollection: true })
  expect(pools.take('pet_yuandan')?.requiresCollection).toBeUndefined()
})

it('keeps collection requirements independent of rarity and rejects duplicate or missing lines', () => {
  const gated = source.replace('- pet_lanbo #', '- { starter: pet_lanbo, requiresCollection: true } #')
  const pools = readEggPools(gated)
  expect(pools.take('pet_lanbo')).toMatchObject({ tier: 'epic', requiresCollection: true })
  expect(() => pools.take('pet_unknown')).toThrow('Missing egg starter')
  expect(() => pools.assertComplete()).toThrow('Unknown egg starters')
  expect(() => readEggPools(source + '    - pet_lanbo\n')).toThrow('Duplicate egg starter')
})

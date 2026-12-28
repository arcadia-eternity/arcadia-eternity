import { expect, it } from 'vitest'
import { resolveHabitats } from '../src/standard/habitats'
import { resolveRoster } from '../src/standard/resolveRoster'
import { standardRoster } from '../src/standard/roster'
import { installedTrials } from '../src/standard/trials'
import { groups, index, relations } from './base'

const base = { groups, relations }
const empty = {}
const roster = { dilan: ['pet_dilan', 'pet_didilan'], yite: ['pet_yite', 'pet_bingyite'] }

it('selects individual forms, including only opted-in evolutions and branches', () => {
  const selected = resolveRoster(roster, index, base, empty)
  expect([...selected.familyBySpecies.keys()]).toEqual(Object.values(roster).flat())
  expect(selected.growth).toEqual([{ from: 'pet_dilan', to: 'pet_didilan', level: 20 }])
  expect([...selected.chipLevels.keys()].sort()).toEqual(['pet_bingyite', 'pet_didilan'])
  expect(selected.familyBySpecies.get('pet_bingyite')).toBe('yite')
  expect(selected.byNumber.has(index.getSpecies('pet_dilante').num)).toBe(false)
  const trials = installedTrials(index, selected.familyBySpecies.keys())
  expect(trials.has('skill_yueyinbaoxi')).toBe(false)
  expect(trials.has('skill_yazhi')).toBe(false)
  expect(trials.get('skill_yitesanlianxing')?.learners).toEqual(['pet_bingyite'])
  const included = installedTrials(index, ['pet_yiluda'])
  expect(included.get('skill_yueyinbaoxi')?.original?.get('pet_yiluda')).toEqual([
    { kind: 'weatherDefeat', goal: 30, mark: 'mark_global_guzhanchang', id: 'skill_xinyuetouchui' },
  ])
})

it('installs all four hidden moves for the standard 伊达 line through 伊鲁达', () => {
  const selected = resolveRoster({ yida: standardRoster.yida }, index, base, empty)
  const trials = installedTrials(index, selected.familyBySpecies.keys())
  for (const skill of ['skill_yueyinbaoxi', 'skill_cangmangjiaoyue', 'skill_cangbaizhipu', 'skill_xinyuedaji']) {
    expect(trials.get(skill)?.original?.get('pet_yiluda'), skill).toHaveLength(1)
  }
})

it('ignores additional base and community forms even when they share numbers or would replace a leader', () => {
  const ns = 'seven-purgatories-community:'
  const line = { [ns + 'momo']: [ns + 'pet_momo', ns + 'pet_moli'] }
  const purgatory = {
    groups: [{ id: 'desire', species: ['pet_momo', 'pet_moli', 'pet_moliya'] }],
    relations: [
      { kind: 'evolution', from: 'pet_momo', to: 'pet_moli', level: 26 },
      { kind: 'evolution', from: 'pet_moli', to: 'pet_moliya', level: 46 },
    ],
  }
  const installed = new Map([
    [ns + 'pet_momo', 320],
    [ns + 'pet_moli', 321],
    [ns + 'pet_moliya', 322],
    ['pet_extra', 401],
    ['other:pet_momo', 320],
  ])
  const source = {
    getSpecies(id: string) {
      const num = installed.get(id)
      if (num === undefined) throw Error('Unknown test species: ' + id)
      return { ...index.getSpecies('pet_dilan'), id, num }
    },
  }
  const selected = resolveRoster(
    line,
    source,
    { groups: [{ id: 'extra', species: ['pet_extra'] }], relations: [] },
    { 'seven-purgatories-community': purgatory },
  )
  expect([...selected.byNumber]).toEqual([
    [320, ns + 'pet_momo'],
    [321, ns + 'pet_moli'],
  ])
  expect(selected.growth).toEqual([{ from: ns + 'pet_momo', to: ns + 'pet_moli', level: 26 }])
  expect(resolveHabitats(selected.byNumber).find(h => h.id === 'bug')?.leaders[0][0]).toBe(414)
})

it('fails on missing, battle-only, disconnected or incorrectly grouped roster entries', () => {
  expect(() => resolveRoster({ missing: ['pet_missing'] }, index, base, empty)).toThrow('pet_missing')
  expect(() => resolveRoster({ sadan: ['pet_baozousadan'] }, index, base, empty)).toThrow('pet_baozousadan')
  expect(() => resolveRoster({ dilan: ['pet_dilan', 'pet_dilante'] }, index, base, empty)).toThrow('pet_dilante')
  expect(() => resolveRoster({ dilan: ['pet_dilan', 'pet_xiuxiu'] }, index, base, empty)).toThrow('pet_xiuxiu')
})

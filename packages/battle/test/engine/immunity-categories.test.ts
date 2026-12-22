import { addMark, AddMarkContext, EffectContext, EffectTrigger, TurnContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { officialMark, petBattle } from './original-pet-battle'

it.each([
  ['pet_pamila', 'skill_juanfa', 'mark_mianyiyichang', ''],
  ['pet_fennisidi', 'skill_wunian', 'mark_mianyiyichang', ''],
  ['pet_qixingpiao', 'skill_chongmian', 'mark_mianyibuliang', ''],
  ['pet_niaozu', 'skill_xukongdun', 'mark_xukongdun', 'mark_linghunchuqiao'],
  ['pet_xiangpishenjun', 'skill_xiangjiaojiejie', 'mark_jiejie', 'mark_xiangjiao'],
])('%s uses %s to block only the described category', (species, skill, ward, prerequisite) => {
  const { battle, owner, opponent, use } = petBattle(species, [skill])
  const pet = owner.activePet
  function apply(id: string) {
    const effect = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, opponent.activePet.skills[0])
    const context = new AddMarkContext(effect, pet, officialMark(id), 1)
    addMark(context)
    return context.available
  }

  use(skill)
  expect(pet.marks.some(mark => mark.baseId === ward)).toBe(true)
  if (prerequisite && !pet.marks.some(mark => mark.baseId === prerequisite)) {
    expect(apply('mark_hunmi')).toBe(true)
    expect(apply(prerequisite)).toBe(true)
  }
  expect(apply('mark_zhongdu')).toBe(ward !== 'mark_mianyibuliang')
  expect(apply('mark_mabi')).toBe(ward === 'mark_mianyibuliang')
})

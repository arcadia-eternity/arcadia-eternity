import { GameRng } from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { petBattle } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

function fireworks(skills: string[], emblem?: string) {
  const game = petBattle('pet_yanhuayan', skills, emblem)
  const target = game.opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = target.stat.maxHp
  vi.spyOn(game.battle, 'random').mockReturnValue(0.75)
  return { ...game, has: (id: string) => target.marks.some(mark => mark.isActive && mark.baseId === id) }
}

it('火药只在之后的火系技能命中时点燃对手', () => {
  const { has, owner, use } = fireworks(['skill_sahuoyao', 'skill_gaokongyanhua', 'skill_yanzhuo'])
  use('skill_sahuoyao', owner, false)
  expect(has('mark_huoyao')).toBe(false)
  use('skill_sahuoyao')
  expect(has('mark_huoyao')).toBe(true)
  expect(has('mark_ranshao')).toBe(false)
  use('skill_gaokongyanhua')
  use('skill_yanzhuo', owner, false)
  expect(has('mark_ranshao')).toBe(false)
  use('skill_yanzhuo')
  expect(has('mark_ranshao')).toBe(true)
  expect(has('mark_shaoshang')).toBe(false)
  use('skill_yanzhuo')
  expect(has('mark_shaoshang')).toBe(true)
})

it('火药纹章使火系技能点燃 对手燃烧时火花四射命中后消耗燃烧并暴击', () => {
  const { has, owner, use } = fireworks(['skill_huohuasishe', 'skill_yanzhuo'], 'mark_emblem_huoyao')
  expect(use('skill_huohuasishe').crit).toBe(false)
  use('skill_yanzhuo', owner, false)
  expect(has('mark_ranshao')).toBe(false)
  use('skill_yanzhuo')
  use('skill_huohuasishe', owner, false)
  expect(has('mark_ranshao')).toBe(true)
  expect(use('skill_huohuasishe').crit).toBe(true)
  expect(has('mark_ranshao')).toBe(false)
})

it('燃烧提高连击数并使低空烟花的80点固伤必定生效', () => {
  const { use, battle } = fireworks([
    'skill_dikongyanhua',
    'skill_jianshehuoxin',
    'skill_yanhuolianzhu',
    'skill_sahuoyao',
  ])
  const endpoint = new GameRng(0)
  vi.spyOn(battle, 'randomInt').mockImplementation(low => endpoint.nextInt(low, low))
  const plain = use('skill_dikongyanhua').damageSummary!.totalHpLoss
  const shortCombo = use('skill_jianshehuoxin').multihitResult
  const longCombo = use('skill_yanhuolianzhu').multihitResult
  use('skill_sahuoyao')
  use('skill_dikongyanhua')
  expect(use('skill_dikongyanhua').damageSummary!.totalHpLoss).toBe(plain + 80)
  expect(use('skill_jianshehuoxin').multihitResult).toBe(shortCombo + 2)
  expect(use('skill_yanhuolianzhu').multihitResult).toBe(longCombo + 3)
})

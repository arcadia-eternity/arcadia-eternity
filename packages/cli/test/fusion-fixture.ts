import { NativePlayerSchema } from '@arcadia-eternity/battle/engine'
import type { RunSpec } from '../src/application/types'

export function fusionSpec(maxHp: number): RunSpec {
  const stats = (n: number) => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n })
  const pet = (species: string, skills: string[], ability: string, emblem: string) => ({
    name: species,
    species,
    skills,
    ability,
    emblem,
    level: 100,
    nature: 'Lonely',
    evs: stats(85),
    ivs: stats(31),
  })
  const leiyi = pet(
    'pet_leiyi',
    ['skill_fengchidianche', 'skill_leimingyanpozhan'],
    'mark_ability_leishen',
    'mark_emblem_juexing',
  )
  const kaisa = pet(
    'pet_kaisa',
    ['skill_huoquan', 'skill_leimingyanpozhan'],
    'mark_ability_yandi',
    'mark_emblem_yangyan',
  )
  const target = pet('pet_dilante', ['skill_ruodianbiaoji'], 'mark_ability_zhongjie', 'mark_emblem_zhuiji')
  return {
    teams: [
      NativePlayerSchema.parse({ name: 'A', team: [leiyi, kaisa] }),
      NativePlayerSchema.parse({ name: 'B', team: [{ ...target, maxHp }] }),
    ],
    seed: '1',
    maxTurns: 25,
    maxActions: 100,
    teamSelection: false,
  }
}

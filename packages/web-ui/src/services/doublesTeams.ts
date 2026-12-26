import { individualValueSpread, Nature } from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { getDefaultTeam } from './defaultTeam'

// Ephemeral teams. Keep the player's saved roster and equipment untouched.
export function doublesTeams() {
  const member = (name: string, species: string, skills: string[]) => ({
    id: nanoid(),
    name,
    species,
    skills,
    level: 100,
    nature: Nature.Jolly,
    ivs: individualValueSpread(31),
    ivMax: individualValueSpread(31),
    evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
  })
  const team = () => [
    member('卡特罗', 'pet_kateluo', ['skill_boudou', 'skill_shensu', 'skill_wuzhezhixin', 'skill_qiangxi']),
    member('卡罗特', 'pet_kaluote', ['skill_boudou', 'skill_shensu', 'skill_renzhezhixin', 'skill_shenpan']),
    ...getDefaultTeam().pets,
    member('水墨飞马', 'pet_shuimofeima', ['skill_chongfeng', 'skill_shuipao', 'skill_niliu', 'skill_xueruoshuipao']),
  ]
  return [
    { name: '双打试玩队', pets: team() },
    { name: '双打陪练', pets: team().reverse() },
  ] as const
}

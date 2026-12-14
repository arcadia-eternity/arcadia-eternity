import { trainingStat } from '@arcadia-eternity/const'
import type { PetSchemaType, SkillSchemaType, SpeciesSchemaType } from '@arcadia-eternity/schema'
import { nanoid } from 'nanoid'
import { encounter, souls, spirits } from './world'
import type { Member, Run } from './run'

export function roster(species: SpeciesSchemaType[], skill: (id: string) => SkillSchemaType) {
  const index = new Map(species.filter(row => !row.battleOnly).map(row => [row.num, row]))
  function get(num: number) {
    const row = index.get(num)
    if (!row) throw Error(`远征缺少图鉴编号 ${num}`)
    return row
  }
  function pool(num: number) {
    return [...new Set(get(num).learnable_skills.map(entry => entry.skill_id))].map(id => skill(id))
  }
  function loadout(num: number, elite = false) {
    const row = get(num)
    const moves = pool(num)
    const rank = (move: SkillSchemaType) =>
      (move.power * (move.element === row.element ? 1.5 : 1) * move.accuracy) / 100 + (move.priority ?? 0) * 6
    const sorted = moves.sort((left, right) => rank(right) - rank(left))
    const attacks = sorted.filter(move => move.category !== 'Climax' && move.category !== 'Status')
    const climax = sorted.filter(move => move.category === 'Climax')
    const preset = row.presets?.[0]?.fields.skills ?? []
    const boss =
      num === 1000
        ? [
            'qingtianxiuluo',
            'shengmingtongdao',
            'wangzhexueni',
            'nishixingzhen',
            'zhenshinikongbo',
            'jinglingwangzhinu',
            'wangzhelunxian',
            'shenglingmieshi',
          ].map(name => `joseph-community:skill_${name}`)
        : num === 496
          ? [
              'skill_kuangbaozhiyi',
              'skill_dujizhiyi',
              'skill_mingwangxuanpan',
              'skill_aomanzhiyi',
              'skill_mingwangmieshi',
              'skill_liuyimotianshan',
              'skill_lianyuhaojie',
            ]
          : []
    if (elite && boss.length) {
      if (boss.some(id => !moves.some(move => move.id === id))) throw Error(`首领技能缺失 ${num}`)
      return boss
    }
    const ids = [
      attacks.find(move => move.rage <= 20)?.id,
      ...preset.slice(0, 2),
      attacks[0]?.id,
      ...preset.slice(2),
      attacks.find(move => move.element !== attacks[0]?.element)?.id,
      sorted.find(move => move.category === 'Status')?.id,
      ...attacks.map(move => move.id),
    ]
    const normal = [...new Set(ids)].filter(
      (id): id is string => !!id && moves.some(move => move.id === id && move.category !== 'Climax'),
    )
    return [...normal.slice(0, elite ? 6 : 4), ...climax.slice(0, elite ? 2 : 1).map(move => move.id)]
  }
  function member(num: number): Member {
    return { num, hp: 1, moves: loadout(num), emblem: '', stance: 'swift' }
  }
  return { get, skill, pool, loadout, member }
}
export type Roster = ReturnType<typeof roster>

export function openingRage(run: Run, catalog: Roster) {
  const alive = run.team.filter(pet => pet.hp > 0)
  const relic = (key: Run['relics'][number]) => run.relics.includes(key)
  const diverse = new Set(alive.map(pet => catalog.get(pet.num).element)).size >= 4
  const relay = run.lastLead !== undefined && run.lastLead !== alive[0].num
  if (run.blessing === 'torrent') return 100
  const crystal = run.blessing === 'crystal' && alive[0].stance === 'swift'
  return Math.min(
    100,
    20 +
      (crystal ? 40 : 0) +
      (relic('relay') && relay ? 25 : 0) +
      (relic('prism') && diverse ? 20 : 0) +
      (relic('ember') && alive[0].hp <= 0.6 ? 35 : 0),
  )
}

export function battleParty(run: Run, catalog: Roster, name: (num: number) => string) {
  const fight = encounter(run)
  const alive = run.team.filter(pet => pet.hp > 0)
  const relic = (key: Run['relics'][number]) => run.relics.includes(key)
  const rage = openingRage(run, catalog)
  const diversity = new Set(alive.map(pet => catalog.get(pet.num).element)).size
  function build(pet: Member, enemy: boolean): PetSchemaType {
    const { num, moves, stance } = pet
    const row = catalog.get(num)
    const level = enemy ? [74, 77, 82, 80, 83, 88, 85, 88, 94, 90, 94, 98, 99, 100, 100][run.step] : 100
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
    const physical = num === 496 || (num !== 1000 && row.baseStats.atk >= row.baseStats.spa)
    const trained = !enemy || fight.elite
    if (trained) {
      evs[physical ? 'atk' : 'spa'] = 252
      evs[stance === 'swift' ? 'spe' : 'hp'] = 252
    }
    const bonus = enemy
      ? num === 1000
        ? 1.5
        : num === 496
          ? 1.2
          : [...spirits, ...souls].includes(num)
            ? 1.15
            : 1
      : (relic('shell') && stance === 'guard' ? 1.25 : 1) *
        (relic('oath') && !pet.emblem ? 1.18 : 1) *
        (run.blessing === 'roots' ? 1 + diversity * 0.07 : run.blessing === 'crystal' && stance === 'guard' ? 1.35 : 1)
    return {
      name: name(num),
      id: nanoid(),
      species: row.id,
      level,
      skills: moves.slice(0, 5),
      nature: 'Hardy',
      evs,
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      ability: row.ability[0],
      emblem: pet.emblem || undefined,
      ...(bonus !== 1 && { maxHp: Math.round(trainingStat('hp', row.baseStats.hp, level, 31, evs.hp, 1) * bonus) }),
    }
  }
  const enemies = fight.enemies.map(num => ({
    ...catalog.member(num),
    moves: catalog.loadout(num, fight.elite),
    emblem: fight.elite ? catalog.get(num).emblem[0] : '',
    stance: num === 1000 || num === 496 ? ('guard' as const) : ('swift' as const),
  }))
  return {
    player: alive.map(pet => build(pet, false)),
    opponent: enemies.map(pet => build(pet, true)),
    opening: {
      health: alive.map(pet => pet.hp),
      rage,
      opponentRage: fight.rage,
      tactical: fight.elite || run.step >= 6,
      clearStageEffect: 'effect_skill_opponent_clear_stage',
      extraSkills: enemies.map(pet => pet.moves.slice(5)),
    },
  }
}

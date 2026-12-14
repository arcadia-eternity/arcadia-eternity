import { BattleMessageType, type BattleMessage, type PetMessage } from '@arcadia-eternity/const'
import type { Roster } from './roster'
import type { Member, Run } from './run'
import { hunt } from './world'

const evolution: Record<number, number[]> = {
  3: [20, 40],
  6: [20, 40],
  9: [20, 40],
  12: [18, 36],
  15: [21, 41],
  17: [20],
  19: [26],
  27: [18, 38],
  29: [31],
  31: [29],
  33: [31],
  36: [17, 37],
  38: [29],
  40: [27],
  42: [28],
  45: [18, 38],
  50: [28],
  57: [20, 40],
  62: [26],
  64: [29],
  66: [28],
  69: [18, 38],
  73: [31],
  80: [29],
  82: [30],
  89: [28],
  112: [28],
  114: [29],
  123: [28],
  125: [29],
  127: [30],
  129: [28],
  141: [29],
  148: [18, 38],
  150: [29],
  157: [30],
  199: [31],
  201: [32],
  203: [32],
  209: [31],
  211: [28],
  213: [28],
  215: [30],
  219: [30],
  221: [30],
  225: [30],
  230: [21, 41],
  240: [31],
  248: [30],
  252: [31],
  268: [21, 41],
  295: [29],
  349: [20, 41],
  414: [29],
}
export function form(family: number, level: number) {
  if (family === 93 || family === 98) return level < 24 ? 91 : family
  return family - (evolution[family]?.filter(threshold => level < threshold).length ?? 0)
}
export function baseLevel(wins: number) {
  return Math.min(100, 10 + Math.floor(Math.min(wins, 25) * 2.2 + Math.max(0, wins - 25) * 1.5))
}

export function recallable(pet: Member) {
  return pet.known.filter(id => !pet.moves.includes(id) && !pet.fresh.includes(id))
}

export function study(pet: Member, catalog: Roster, slot: number, id: string, recall = false) {
  const previous = pet.moves[slot]
  if (!previous || !pet.known.includes(id) || pet.moves.includes(id) || pet.fresh.includes(id) === recall) return false
  if ((catalog.skill(id).category === 'Climax') !== (catalog.skill(previous).category === 'Climax')) return false
  pet.fresh = pet.fresh.filter(move => move !== id)
  pet.moves[slot] = id
  return true
}

export function closeLesson(run: Run) {
  run.team.forEach(pet => {
    pet.fresh = []
  })
  run.discoveries = []
}

export function battleFacts(
  team: readonly PetMessage[],
  log: readonly BattleMessage[],
  opening?: readonly PetMessage[],
) {
  const facts = team.map((pet, index) => ({
    played: index === 0,
    kill: false,
    final: false,
    low: false,
    last: '',
    finish: '',
    bled: false,
    healed: false,
    critical: false,
    spent: 0,
    status: false,
    hp: (opening?.[index]?.currentHp ?? pet.currentHp) / pet.maxHp,
    fullKill: false,
    bomb: false,
    bombKill: false,
  }))
  const index = (id: string) => team.findIndex(pet => pet.id === id)
  for (const message of log) {
    switch (message.type) {
      case BattleMessageType.PetSwitch: {
        const entry = facts[index(message.data.toPet)]
        if (entry) entry.played = true
        break
      }
      case BattleMessageType.SkillUse: {
        const position = index(message.data.user)
        const entry = facts[position]
        if (entry) {
          entry.played = true
          entry.last = message.data.baseSkill
          entry.bomb ||= entry.last === 'skill_jishengzhadan'
          entry.spent += message.data.rage
          entry.status ||= !!team[position].skills?.some(
            skill => skill.baseId === entry.last && skill.category === 'Status',
          )
        }
        break
      }
      case BattleMessageType.Damage: {
        const { target, source, currentHp, maxHp, isCrit, effectiveness } = message.data
        const hit = facts[index(target)]
        if (!hit && currentHp === 0 && message.data.result?.origin.effectId === 'effect_mark_self_damage_on_expire') {
          const caster = facts.find(entry => entry.bomb)
          if (caster) caster.bombKill = true
        }
        if (hit) hit.hp = currentHp / maxHp
        if (hit && hit.last === 'skill_shixue' && currentHp === 1 && message.data.result?.origin.petId === target)
          hit.bled = true
        const entry = facts[index(message.data.result?.origin.petId ?? source)]
        if (entry && !hit) entry.critical ||= isCrit || effectiveness > 1
        break
      }
      case BattleMessageType.HpChange: {
        const { pet, after, maxHp } = message.data
        const entry = facts[index(pet)]
        if (entry) {
          entry.hp = after / maxHp
          entry.bled ||= after === 1 && entry.last === 'skill_shixue'
        }
        break
      }
      case BattleMessageType.Heal: {
        const entry = facts[index(message.data.target)]
        if (entry && message.data.amount > 0) {
          entry.healed = true
          entry.hp = Math.min(1, entry.hp + message.data.amount / team[index(message.data.target)].maxHp)
        }
        break
      }
      case BattleMessageType.PetDefeated: {
        const entry = facts[index(message.data.killer ?? '')]
        if (index(message.data.pet) >= 0) break
        facts.forEach(other => {
          other.final = false
        })
        if (entry) {
          entry.final = true
          entry.kill = true
          entry.low ||= entry.hp > 0 && entry.hp < 1 / 8
          entry.fullKill ||= entry.hp === 1
          entry.finish = entry.last
        }
      }
    }
  }
  return facts.map((entry, index) => ({ ...entry, hp: team[index].currentHp / team[index].maxHp }))
}
export type Facts = ReturnType<typeof battleFacts>

const challenges: Record<string, string> = {
  skill_dixiulazhinu: '三主宠同场出战，由自己用必杀终结',
  skill_yanzhiyizhi: '参与 5 场胜利',
  skill_juechufengsheng: '体力不足 1/8 时击败对手',
  skill_bumiezhixin: '用嗜血降至 1 点体力并存活',
  skill_shuihuajianshe: '参与 5 场胜利',
  skill_yanmo: '在水脉氏族出战获胜',
  skill_ruodianbiaoji: '体力不足 1/8 时击败对手',
  skill_qianyesha: '满血击败对手',
  skill_jishengzhadan: '参与 5 场胜利',
  skill_yinbaozhongzi: '使用寄生炸弹击败对手',
}
export function lessonHint(id: string, order: number) {
  return challenges[id] ?? ['参与 5 场胜利', '使用属性技能并存活', '三回合内击败对手', '用必杀技击败对手'][order % 4]
}

export function grow(run: Run, catalog: Roster, facts: Facts) {
  closeLesson(run)
  const alive = run.team.filter(pet => pet.hp > 0)
  const trace = hunt(run)
  const played = facts.filter(entry => entry.played)
  if (
    trace.clue &&
    run.step < trace.step &&
    (
      {
        301: played.some(entry => entry.healed),
        302: played.some(entry => entry.hp > 0 && entry.hp <= 0.5),
        303: played.reduce((sum, entry) => sum + entry.spent, 0) >= 35,
        304: played.some(entry => entry.hp >= 1),
        305: played.some(entry => entry.critical),
        306: played.some(entry => entry.status),
        307: run.lastTurns <= 3,
        739: run.lastTurns <= 3,
        740: played.length >= 2,
        741: played.some(entry => entry.status),
      } as Record<number, boolean>
    )[trace.num]
  )
    run.pursuit++
  const trio = [3, 6, 9].every(num => alive.some((pet, index) => pet.num === num && facts[index]?.played))
  for (const pet of run.team) {
    const entry = facts[alive.indexOf(pet)]
    if (entry?.played) pet.wins++
    const previous = pet.num
    pet.level = Math.min(100, baseLevel(run.step + 1) + Math.min(3, Math.floor(pet.wins / 5)))
    pet.num = form(pet.family, pet.level)
    if (previous !== pet.num) {
      if (pet.emblem && !catalog.get(pet.num).emblem.includes(pet.emblem)) {
        pet.emblem = catalog.get(pet.num).emblem[0] ?? ''
      }
      run.discoveries.push({ num: pet.num, family: pet.family, from: previous })
    }
    let hidden = 0
    for (const move of catalog.lessons(pet.num)) {
      const order = move.hidden ? hidden++ : 0
      const id = move.skill_id
      if (move.level > pet.level || pet.known.includes(id)) continue
      if (move.hidden) {
        if (pet.level <= 60) continue
        const climax = !!entry?.finish && catalog.skill(entry.finish)?.category === 'Climax'
        const qualified: Record<string, boolean> = {
          skill_dixiulazhinu: trio && climax && !!entry?.final,
          skill_yanzhiyizhi: pet.wins >= 5,
          skill_juechufengsheng: !!entry?.low,
          skill_bumiezhixin: !!entry?.bled && entry.hp > 0,
          skill_shuihuajianshe: pet.wins >= 5,
          skill_yanmo: run.path.at(-1) === 'water' && !!entry?.played,
          skill_ruodianbiaoji: !!entry?.low,
          skill_qianyesha: !!entry?.fullKill,
          skill_jishengzhadan: pet.wins >= 5,
          skill_yinbaozhongzi: !!entry?.bombKill,
        }
        if (!(
          qualified[id] ??
          [pet.wins >= 5, entry?.status && entry.hp > 0, entry?.kill && run.lastTurns <= 3, climax][order % 4]
        ))
          continue
      }
      pet.known.push(id)
      const ultimate = catalog.skill(id).category === 'Climax'
      const slots = pet.moves.filter(move => (catalog.skill(move).category === 'Climax') === ultimate)
      if (slots.length < (ultimate ? 1 : 4)) pet.moves.push(id)
      else pet.fresh.push(id)
      run.discoveries.push({ num: pet.num, family: pet.family, skill: id, hidden: move.hidden })
    }
  }
}

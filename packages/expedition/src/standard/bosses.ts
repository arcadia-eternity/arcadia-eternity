import { individualValueSpread } from '@arcadia-eternity/const'
import { stargazer, stargazerSkills } from './starRoster'
import { stargazerPolicy } from './starPolicies'
import type { EncounterRules } from '../run/encounters'
import { chapterFor } from '../world/schedule'
import type { BattlePolicy, InitialMark } from '@arcadia-eternity/battle/engine'
import type { PetMessage } from '@arcadia-eternity/const'
import {
  reactions,
  fieldNotice,
  guardianBreak,
} from '@arcadia-eternity/expedition-assets/battle/standard/guardianBreaks'
import type { Stop } from '../world/schedule'
import type { Run } from '../run/state'
import { guardian, guardianBoss, guardianPolicy } from './guardians'
import { sptId, sptPolicy } from './spt'
import {
  awakening,
  liberation,
  underworld,
  finalFighter,
  finaleLevel,
  finalePlan,
  finalePolicy,
} from '@arcadia-eternity/expedition-assets/battle/standard/finale'

interface Status {
  phase: number
  total: number
  field?: string
  segments?: number
  trait?: { id: string; active: boolean }
  title: string
}
type Vitals = Pick<PetMessage, 'speciesID'> & {
  readonly marks: readonly {
    readonly baseId: string
    readonly stack: number
    readonly counters?: { readonly storedDamage?: number }
  }[]
}
type Boss = {
  species: string
  opening?: () => InitialMark[]
  policy: string
  forecast: () => string[]
  fighter: NonNullable<NonNullable<EncounterRules['lead']>['fighter']>
  status: (pet: Vitals) => Status | undefined
}
const registry = new Map<string, Boss>([
  [
    'stargazer',
    {
      species: stargazer,
      policy: stargazerPolicy,
      forecast: () => [
        '星移使双攻、双防和速度每 2 级降低 1 点（最多 50 点），可用其他天气覆盖',
        '幻盾记录最近一击，单次至多 400 点。星尘裁决追加记录的伤害。',
      ],
      fighter: () => ({
        maxHp: 1100,
        nature: 'Hardy',
        ivs: { ...individualValueSpread(16), hp: 31 },
        evs: { ...individualValueSpread(0), hp: 252 },
        skills: [...stargazerSkills],
        emblem: 'star-shadow-community:mark_emblem_canxing',
      }),
      status(pet) {
        const shield = pet.marks.find(m => m.baseId === 'star-shadow-community:mark_xingchenhuandun')
        return {
          phase: 1,
          total: 1,
          segments: 5,
          title: '浩瀚星空之主宰',
          field: shield ? '幻盾储伤 ' + (shield.counters?.storedDamage ?? 0) : undefined,
        }
      },
    },
  ],
  [
    'joseph',
    {
      species: 'joseph-community:pet_yuese',
      policy: liberation,
      forecast: () => [
        '保留 30 怒 · 体力降至 65% 后可捕获灵魂',
        '体力降至 30% 时解放，清除可驱散印记和能力等级，回满怒气，攻击先制 +1，回合末额外回 20 怒',
      ],
      fighter: hp => finalFighter(hp, liberation),
      status(pet) {
        const stack = signal(pet, liberation)
        if (!stack) return
        const { stage } = finalePlan(liberation, stack)
        return {
          phase: stage,
          total: 3,
          segments: 5,
          title: ['精灵王', '捕获灵魂', '精灵王解放'][stage - 1],
        }
      },
    },
  ],
  [
    'satan',
    {
      species: 'pet_sadan',
      policy: awakening,
      opening: () => [
        { baseId: underworld, stack: 1 },
        { baseId: awakening, stack: 1 },
      ],
      forecast: () => [
        '体力首次降至 50% 后，下一次主动施放冥王灭世，不消耗怒气',
        '冥变恢复 30% 体力 · 暴走后回合末额外回 30 怒，体力低于 25% 可用炼狱浩劫',
      ],
      fighter: hp => finalFighter(hp, awakening),
      status(pet) {
        const stack = signal(pet, awakening)
        if (!stack) return
        const transformed = pet.speciesID === 'pet_baozousadan'
        return {
          phase: transformed ? 2 : 1,
          total: 2,
          segments: 5,
          title: transformed ? '暴走撒旦' : '七宗炼狱',
        }
      },
    },
  ],
])
function signal(pet: Vitals, key: string) {
  return pet.marks.find(m => m.baseId === key)?.stack
}
export function bossForecast(run: Run) {
  return run.wins >= 40 ? registry.get(run.story)?.forecast() : undefined
}
export function finalBoss(run: Run) {
  if (run.phase.kind !== 'battle' || run.phase.encounter.kind !== 'final') return
  const boss = registry.get(run.story)
  if (boss && boss.species === run.phase.encounter.enemies[0].species) return boss
}
type PartyLevels = { team: readonly { level: number }[] }
export function guardianLevel(run: PartyLevels) {
  return Math.max(...run.team.map(m => m.level)) + 5
}
export function encounterLevel(
  run: PartyLevels,
  stop: Pick<Stop, 'invitation' | 'level' | 'kind'> & { roster: readonly string[] },
) {
  if (stop.kind === 'final' && [...registry.values()].some(b => b.species === stop.roster[0])) return finaleLevel
  return stop.kind === 'leader' && stop.invitation && guardianBoss(stop.roster[0]) ? guardianLevel(run) : stop.level
}
export function guardianController(species: string, level: number) {
  return level <= 100 ? guardian : [guardian, species, level].join('/')
}
export function invitedGuardian(run: Run) {
  if (run.phase.kind !== 'battle') return
  const e = run.phase.encounter
  return e.kind === 'leader' && e.invitation ? guardianBoss(e.enemies[0].species) : undefined
}
export function finaleEncounter(run: Run): EncounterRules | undefined {
  const boss = finalBoss(run)
  if (!boss) return
  return {
    policy: boss.policy,
    ...(boss.policy === stargazerPolicy && { history: { capacity: 512 } }),
    openingRage: 30,
    lead: { fighter: boss.fighter, divisions: 5, marks: boss.opening?.() },
  }
}

export function guardianEncounter(run: Run): EncounterRules | undefined {
  const boss = invitedGuardian(run)
  if (!boss) return
  const level = guardianLevel(run)
  const chapter = chapterFor(run.wins) + 1
  return {
    policy: guardianController(boss.species, level),
    openingRage: 20,
    lead: {
      fighter: hp => boss.fighter(hp, level, chapter),
      divisions: boss.divisions,
      marks: boss.opening(),
    },
    recovery: 'victory',
  }
}

export function bossStatus(run: Run, pet: PetMessage, turn: number, target?: PetMessage): Status | undefined {
  const trial = invitedGuardian(run)
  const state = trial && signal(pet, guardian)
  if (trial && state) {
    const { kind, divisions } = reactions[trial.species]
    const info = trial.status(state)
    const notice = fieldNotice(kind, turn + 1, signal(pet, guardianBreak) ?? 1, pet.maxHp)
    const shield = signal(pet, 'northern-spirit-beasts-community:mark_xueyi')
    const warped = signal(pet, 'southern-soul-beasts-community:mark_niuqulichang')
    const worms = kind === 'bug' && target && signal(target, 'southern-soul-beasts-community:mark_shifuchong')
    const field = worms
      ? notice + ' · 当前 ' + worms + ' 层，爆发 ' + worms * 30
      : shield
        ? '血衣 ' + shield + ' · ' + notice
        : warped
          ? '扭曲中 · 克制攻击解除'
          : notice
    return { ...info, field, segments: divisions }
  }
  return finalBoss(run)?.status(pet)
}
const policies: Record<string, BattlePolicy> = {
  [sptId]: sptPolicy,
  [guardian]: guardianPolicy,
  // Only scripted foes may exceed the training cap. Keep player inputs capped.
  ...Object.fromEntries(
    Object.keys(reactions).flatMap(species =>
      [101, 102, 103, 104, 105].map(level => [
        guardianController(species, level),
        { ...guardianPolicy, scriptedLevel: { species, level } },
      ]),
    ),
  ),
  [awakening]: finalePolicy(awakening),
  [liberation]: finalePolicy(liberation),
}

// Every boss controller inherits the encounter rules, including future registrations.
export const bossPolicies: Record<string, BattlePolicy> = Object.fromEntries(
  Object.entries(policies).map(([id, policy]) => [id, { ...policy, skillSlots: 'encounter' as const }]),
)

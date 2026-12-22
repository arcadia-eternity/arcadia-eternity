import { type BattlePolicy, type InitialMark } from '@arcadia-eternity/battle/engine'
import type { PetMessage } from '@arcadia-eternity/const'
import {
  reactions,
  fieldNotice,
  guardianBreak,
} from '@arcadia-eternity/expedition-assets/battle/standard/guardianBreaks'
import type { Stop } from '../world/schedule'
import type { Run } from '../run/state'
import { guardian, guardianBoss, guardianPolicy } from './guardians'
import { tactics } from './tactics'
import {
  awakening,
  liberation,
  finalFighter,
  finaleLevel,
  finalePlan,
  finalePolicy,
} from '@arcadia-eternity/expedition-assets/battle/standard/finale'

import {
  intent,
  king,
  kingPhase,
  sins,
  underworld,
} from '@arcadia-eternity/expedition-assets/battle/standard/bossRules'
export { intent, king, kingPhase, sins, underworld }
// The pair is part of a persisted controller key in earlier journeys.
const legacySouls = [
  'shengmingtongdao',
  'wangzhexueyi',
  'fenlingtianqu',
  'baolihuangquan',
  'wangzhedizhen',
  'wangzhelunxian',
  'lingyikongbu',
]
const move = (suffix: string) => 'joseph-community:skill_' + suffix
const wave = move('zhenshinikongbo')
const verdict = 'skill_mingwangmieshi'
const flash = 'skill_liuyimotianshan'
interface Status {
  phase: number
  total: number
  field?: string
  segments?: number
  trait?: { id: string; active: boolean }
  title: string
  skill?: string
  intent?: string
}
type Vitals = Pick<PetMessage, 'speciesID' | 'currentHp' | 'maxHp'> & {
  readonly marks: readonly { readonly baseId: string; readonly stack: number }[]
}
type Boss = {
  species: string
  opening?: () => InitialMark[]
  policy: (run: Run) => string
  forecast: (run: Run) => string[]
  fighter: (baseHp: number) => { maxHp: number; skills: string[]; ability?: string; emblem?: string }
  status: (run: Run, pet: Vitals, turn: number, rage: number) => Status
}
const registry = new Map<string, Boss>([
  [
    'joseph',
    {
      species: 'joseph-community:pet_yuese',
      policy: () => liberation,
      forecast: () => [
        '保留 30 怒 · 体力降至 65% 后可捕获灵魂',
        '体力降至 30% 时解放，清除可驱散印记和能力等级，回满怒气，攻击先制 +1，回合末额外回 20 怒',
      ],
      fighter: hp => finalFighter(hp, liberation),
      status(_run, pet, _turn, rage) {
        const stack = signal(pet, liberation)
        if (stack) {
          const { stage, skill } = finalePlan(liberation, stack)
          const sand = pet.marks.some(m => m.baseId.endsWith(':mark_shapo'))
          return {
            phase: stage,
            total: 3,
            segments: 5,
            skill,
            title: ['精灵王', '捕获灵魂', '精灵王解放'][stage - 1],
            intent: sand ? '沙魄 · 必中必暴' : stage === 3 ? '攻击先制 +1 · 回合末额外回 20 怒' : '保留 30 怒',
          }
        }
        // Already running battles can still contain the original resonance tracker.
        const state = signal(pet, king)
        const phase = state === intent.liberated ? 4 : kingPhase(pet.currentHp, pet.maxHp)
        const hints: string[] = []
        if (phase === 2 && state === intent.bloodWindow && rage < 70) hints.push('血逆机会')
        if (phase === 4) hints.push('攻击先制 +1 · 回合末额外回 50 怒')
        if (rage >= 100) hints.push('震世逆空波可用')
        if (state === intent.first || state === intent.second) hints.push('抵挡异常 ×1')
        if (state !== undefined && state >= intent.first && state <= intent.secondSpent) hints.push('保留 30 怒')
        return {
          phase,
          total: 4,
          segments: 5,
          title: ['圣斩', '血逆', '王魄', '精灵王解放'][phase - 1],
          intent: hints.join(' · ') || undefined,
        }
      },
    },
  ],
  [
    'satan',
    {
      species: 'pet_sadan',
      policy: () => awakening,
      opening: () => [
        { baseId: underworld, stack: 1 },
        { baseId: awakening, stack: 1 },
      ],
      forecast: () => [
        '体力首次降至 50% 后，下一次主动施放冥王灭世，不消耗怒气',
        '冥变恢复 30% 体力 · 暴走后回合末额外回 30 怒，体力低于 25% 可用炼狱浩劫',
      ],
      fighter: hp => finalFighter(hp, awakening),
      status(_run, pet, _turn, rage) {
        const stack = signal(pet, awakening)
        if (stack) {
          const { skill, stage } = finalePlan(awakening, stack)
          const transformed = pet.speciesID === 'pet_baozousadan'
          return {
            phase: transformed ? 2 : 1,
            total: 2,
            segments: 5,
            skill,
            title: transformed ? '暴走撒旦' : '七宗炼狱',
            intent: transformed
              ? '首击附伤 ' + Math.floor((pet.maxHp - pet.currentHp) / 20)
              : stage === 2
                ? '变身不耗怒气'
                : '半血后变身',
          }
        }
        const transformed = pet.speciesID === 'pet_baozousadan'
        return {
          phase: transformed ? 2 : 1,
          total: 2,
          title: transformed ? '暴走撒旦' : '七宗炼狱',
          intent: transformed
            ? (rage >= 100 ? '六翼瀎天闪可用 · ' : '') +
              '回合末额外回 30 怒 · 首击附伤 ' +
              Math.floor((pet.maxHp - pet.currentHp) / 20)
            : rage >= 100
              ? '冥王灭世可用'
              : undefined,
        }
      },
    },
  ],
])
function signal(pet: Vitals, key: string) {
  return pet.marks.find(m => m.baseId === key)?.stack
}
export function bossForecast(run: Run) {
  return run.wins >= 40 ? registry.get(run.story)?.forecast(run) : undefined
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
export function bossStatus(
  run: Run,
  pet: PetMessage,
  turn: number,
  rage: number,
  target?: PetMessage,
): Status | undefined {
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
  return finalBoss(run)?.status(run, pet, turn, rage)
}
// Preserve controller keys and scoring for battles saved before the finale redesign.
function legacyPolicy(key: string, soulMoves: string[] = []): BattlePolicy {
  const blood = move('wangzhexueni')
  const ranked = tactics('champion', ({ self, opponent }, skill) => {
    const id = skill.baseId
    const foe = opponent.active
    if (key === underworld) {
      const enraged = self.active.speciesID === 'pet_baozousadan'
      if (id === verdict || id === flash) return 500
      if (id === sins[2][0] && foe.currentHp === foe.maxHp) return 35
      if (id === sins[0][0] && !enraged) return 22
      if (id === sins[6][0] && enraged) return 25
      return 0
    }
    const phase =
      signal(self.active, king) === intent.liberated ? 4 : kingPhase(self.active.currentHp, self.active.maxHp)
    if (id === wave) return phase === 4 ? 500 : 65
    if (id === blood) return 45
    if (phase === 1 && id === move('huankongshengzhan')) return 25
    if (phase === 3 && soulMoves.includes(id)) {
      const state = signal(self.active, king)
      const guarded = state === intent.first || state === intent.second
      return guarded ? 55 : skill.power > 0 ? 20 : 0
    }
    if (phase === 4 && skill.power > 0) return 10 + skill.priority * 8
    return 0
  })
  return {
    decide(ctx) {
      if (key !== king) return ranked.decide(ctx)
      const { active, rage } = ctx.self
      if (kingPhase(active.currentHp, active.maxHp) === 2 && signal(active, king) === intent.bloodWindow && rage < 70)
        return ranked.decide(ctx)
      const actions = ctx.actions.filter(action => ctx.skill(action)?.baseId !== blood)
      return ranked.decide(actions.length ? { ...ctx, actions } : ctx)
    },
    scriptedLevel: { species: key === king ? 'joseph-community:pet_yuese' : 'pet_sadan', level: 105 },
  }
}
const policies: Record<string, BattlePolicy> = {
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
  ...Object.fromEntries(
    legacySouls.flatMap(a =>
      legacySouls.filter(b => b !== a).map(b => [[king, a, b].join('/'), legacyPolicy(king, [move(a), move(b)])]),
    ),
  ),
  [underworld]: legacyPolicy(underworld),
  [awakening]: finalePolicy(awakening),
  [liberation]: finalePolicy(liberation),
}

// Every boss controller inherits the encounter rules, including future registrations.
export const bossPolicies: Record<string, BattlePolicy> = Object.fromEntries(
  Object.entries(policies).map(([id, policy]) => [id, { ...policy, skillSlots: 'encounter' as const }]),
)

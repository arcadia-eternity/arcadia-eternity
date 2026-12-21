import { GameRng, type BattlePolicy, type InitialMark } from '@arcadia-eternity/battle/engine'
import type { PetMessage } from '@arcadia-eternity/const'
import { reactions } from '@arcadia-eternity/expedition-assets/battle/standard/guardianBreaks'
import type { Stop } from '../world/schedule'
import type { Run } from '../run/state'
import { guardian, guardianBoss, guardianPolicy } from './guardians'
import { tactics } from './tactics'
import { identity } from '../run/party'

import {
  intent,
  king,
  kingPhase,
  sins,
  underworld,
} from '@arcadia-eternity/expedition-assets/battle/standard/bossRules'
export { intent, king, kingPhase, sins, underworld }
const souls: Record<string, [string, string]> = {
  grass: ['shengmingtongdao', '草目 · 生命通道'],
  water: ['wangzhexueyi', '水脉 · 王者血衣'],
  fire: ['fenlingtianqu', '火幻 · 焚灵天躯'],
  sand: ['baolihuangquan', '沙爪 · 暴戾皇拳'],
  ground: ['wangzhedizhen', '地月 · 王者地震'],
  ice: ['wangzhelunxian', '冰沁 · 王者沦陷'],
  fly: ['lingyikongbu', '飞翼 · 灵翼空步'],
}
const move = (suffix: string) => 'joseph-community:skill_' + suffix
function resonance(run: Run) {
  const path = run.path?.slice(0, 4) ?? []
  return new GameRng(identity(run.seed, 'resonance', ...path))
    .shuffle(path)
    .slice(0, 2)
    .map(k => souls[k])
}
const wave = move('zhenshinikongbo')
const verdict = 'skill_mingwangmieshi'
const satanMoves = ['skill_shenpan_jiangtefang', ...sins.map(([id]) => id), verdict]
const flash = 'skill_liuyimotianshan'
interface Status {
  phase: number
  total: number
  segments?: number
  trait?: { id: string; active: boolean }
  title: string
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
  fighter: (run: Run) => { maxHp: number; skills: string[]; ability?: string; emblem?: string }
  status: (run: Run, pet: Vitals, turn: number, rage: number) => Status
}
const registry = new Map<string, Boss>([
  [
    'joseph',
    {
      species: 'joseph-community:pet_yuese',
      policy: run => [king, ...resonance(run).map(s => s[0])].join('/'),
      forecast: run => [
        ...resonance(run).map((s, i) => '王魄 ' + (i + 1) + ' · ' + s[1]),
        '第二段首回合可用血逆 · 两招王魄全程可用',
        '体力降至 20% 时回满怒气并清除异常和能力下降，之后攻击先制 +1，回合末额外回 50 怒',
      ],
      fighter: run => ({
        maxHp: 1150,
        ability: king,
        skills: [move('huankongshengzhan'), move('wangzhexueni'), ...resonance(run).map(s => move(s[0])), wave],
      }),
      status(_run, pet, _turn, rage) {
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
      policy: () => underworld,
      opening: () => [{ baseId: underworld, stack: intent.idle }],
      forecast: () => [
        '狂暴之翼回怒 · 满怒可直接释放冥王灭世',
        '冥变恢复 30% 体力 · 暴走后回合末额外回 30 怒，每招首次命中附加自身已损体力的 5% 伤害',
      ],
      fighter: () => ({
        maxHp: 1000,
        emblem: 'mark_emblem_mingbian',
        skills: [...satanMoves],
      }),
      status(_run, pet, _turn, rage) {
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
export function bossStatus(run: Run, pet: PetMessage, turn: number, rage: number): Status | undefined {
  const trial = invitedGuardian(run)
  const state = trial && signal(pet, guardian)
  if (trial && state) return trial.status(state)
  return finalBoss(run)?.status(run, pet, turn, rage)
}
function policy(key: string, soulMoves: string[] = []): BattlePolicy {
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
    Object.values(souls).flatMap(([a]) =>
      Object.values(souls)
        .filter(([b]) => b !== a)
        .map(([b]) => [[king, a, b].join('/'), policy(king, [move(a), move(b)])]),
    ),
  ),
  [underworld]: policy(underworld),
}

// Every boss controller inherits the encounter rules, including future registrations.
export const bossPolicies: Record<string, BattlePolicy> = Object.fromEntries(
  Object.entries(policies).map(([id, policy]) => [id, { ...policy, skillSlots: 'encounter' as const }]),
)

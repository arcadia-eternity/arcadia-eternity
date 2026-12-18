import { GameRng, battlePolicies, type BattlePolicy, type InitialMark } from '@arcadia-eternity/battle/engine'
import type { PetMessage } from '@arcadia-eternity/const'
import type { Run } from '../run/state'
import { guardian, guardianBoss, guardianPolicy } from './guardians'
import { identity } from '../run/party'

export const king = 'expedition/king'
export const underworld = 'expedition/underworld'
export const intent = {
  idle: 1,
  charging: 2,
  ready: 3,
  first: 4,
  firstSpent: 5,
  second: 6,
  secondSpent: 7,
  rest: 8,
} as const
export const sins = [
  ['skill_kuangbaozhiyi', '狂暴之翼'],
  ['skill_yuwangzhiyi', '欲望之翼'],
  ['skill_baoshizhixin', '暴食之心'],
  ['skill_tanlanzhiyi', '贪婪之翼'],
  ['skill_xuruozhiyi', '虚弱之翼'],
  ['skill_dujizhiyi', '妒忌之翼'],
  ['skill_aomanzhiyi', '傲慢之翼'],
] as const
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
export function kingPhase(hp: number, max: number) {
  return Math.max(1, Math.min(5, 6 - Math.ceil((5 * hp) / max)))
}
const wave = move('zhenshinikongbo')
const verdict = 'skill_mingwangmieshi'
const flash = 'skill_liuyimotianshan'
interface Status {
  phase: number
  total: number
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
        ...resonance(run).map((s, i) => '第' + (i + 3) + '段 · ' + s[1]),
        '王魄出招时保留 30 怒，抵挡一次异常',
      ],
      fighter: run => ({
        maxHp: 1150,
        ability: king,
        skills: [move('huankongshengzhan'), move('wangzhexueni'), ...resonance(run).map(s => move(s[0])), wave],
      }),
      status(run, pet, _turn, rage) {
        const phase = kingPhase(pet.currentHp, pet.maxHp)
        const state = signal(pet, king)
        const soul =
          state === intent.first || state === intent.firstSpent
            ? 0
            : state === intent.second || state === intent.secondSpent
              ? 1
              : -1
        return {
          phase,
          total: 5,
          title: ['圣斩', '血逆', '王魄 · 壹', '王魄 · 贰', '逆空'][phase - 1],
          intent:
            soul >= 0
              ? resonance(run)[soul][1] +
                ' · 保留 30 怒' +
                (state === intent.first || state === intent.second ? ' · 抵挡异常 ×1' : '')
              : state === intent.charging
                ? '蓄力 · 下回合震世逆空波'
                : state === intent.ready
                  ? rage >= 100
                    ? '震世逆空波 · 先制 +4 · 穿盾 · 无视防御强化'
                    : '怒气不足 · 取消逆空波'
                  : phase === 2
                    ? '王者血逆'
                    : phase === 1
                      ? '幻空圣斩'
                      : undefined,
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
      forecast: () => ['狂暴之翼回怒 · 七罪轮换', '冥变 · 变身时恢复 30% 体力'],
      fighter: () => ({
        maxHp: 1000,
        emblem: 'mark_emblem_mingbian',
        skills: ['skill_shenpan_jiangtefang', sins[0][0], verdict],
      }),
      status(_run, pet, turn, rage) {
        const transformed = pet.speciesID === 'pet_baozousadan'
        const state = signal(pet, underworld)
        return {
          phase: transformed ? 2 : 1,
          total: 2,
          title: transformed ? '暴走撒旦' : '七宗炼狱',
          intent:
            state === intent.charging
              ? '蓄力 · 下回合冥王灭世 · 变身回血 30%'
              : state === intent.ready
                ? rage >= 100
                  ? '冥王灭世'
                  : '怒气不足 · 取消变身'
                : transformed && rage >= 100
                  ? '六翼瀎天闪'
                  : sins[Math.max(0, turn) % sins.length][1],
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
function policy(
  key: string,
  ultimate: string,
  preferred: (pet: Vitals, state: number | undefined, turn: number, rage: number) => string | undefined,
): BattlePolicy {
  return {
    decide(ctx) {
      const { active, rage } = ctx.self
      const state = signal(active, key)
      const wanted = state === intent.ready ? ultimate : preferred(active, state, ctx.turn, rage)
      const choices = ctx.actions.filter(a => ctx.skill(a)?.baseId !== ultimate || state === intent.ready)
      if (state === intent.charging && key === king) {
        const wait = choices.find(a => a.type === 'do-nothing')
        if (wait) return wait
      }
      const match = choices.find(a => wanted && ctx.skill(a)?.baseId === wanted)
      if (match) return match
      const safe = choices.filter(a => {
        const skill = ctx.skill(a)
        return (
          !skill ||
          (key === king ? [move('huankongshengzhan'), move('wangzhexueni')].includes(skill.baseId) : skill.rage < 100)
        )
      })
      return battlePolicies.offensive.decide({
        ...ctx,
        actions: safe.length ? safe : choices.length ? choices : ctx.actions,
      })
    },
  }
}
export const bossPolicies = {
  [guardian]: guardianPolicy,
  ...Object.fromEntries(
    Object.values(souls).flatMap(([a]) =>
      Object.values(souls)
        .filter(([b]) => b !== a)
        .map(([b]) => [
          [king, a, b].join('/'),
          policy(king, wave, (pet, state) => {
            const phase = kingPhase(pet.currentHp, pet.maxHp)
            if (state === intent.first || state === intent.firstSpent) return move(a)
            if (state === intent.second || state === intent.secondSpent) return move(b)
            if (state === intent.charging) return undefined
            return move(phase === 2 ? 'wangzhexueni' : 'huankongshengzhan')
          }),
        ]),
    ),
  ),
  [underworld]: policy(underworld, verdict, (pet, state, turn, rage) =>
    pet.speciesID === 'pet_baozousadan' && rage >= 100
      ? flash
      : state === intent.charging
        ? 'skill_shenpan_jiangtefang'
        : sins[(turn - 1) % sins.length][0],
  ),
}

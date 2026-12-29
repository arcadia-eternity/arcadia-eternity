import type { ContentIndex, EffectContext, Pet } from '@arcadia-eternity/battle/engine'
import type { EffectTrigger } from '@arcadia-eternity/const'
import type { Move } from './gems'
import type { Benefits, Reward } from '../../../packages/expedition/src/rewards/catalog'
import type { Member, Run } from '../../../packages/expedition/src/run/state'

export interface PartnerGem {
  id: string
  name: string
  rarity: 'rare' | 'epic' | 'legendary'
  detail?: string
  describe: (stacks: number, skills: readonly Move[]) => string
  preview?: (member: Member, index: ContentIndex, stacks: number) => string
  accepts: (skills: readonly Move[]) => boolean
  available?: (member: Member, index: ContentIndex, benefits?: Benefits) => boolean
  unique?: boolean
  mustKeepAttack?: true
  exclusive?: string
  excludesSkills?: readonly string[]
  effects?: import('./gemEffects').GemEffects
  powerPercent?: (move: Move, skills: readonly Move[]) => number
  rageDelta?: (move: Move) => number
  beforeMultiHit?: (ctx: EffectContext<EffectTrigger.BeforeMultiHit>, stacks: number) => void
  afterCast?: (ctx: EffectContext<EffectTrigger.SkillUseEnd>, stacks: number) => void
  turnEnd?: (ctx: EffectContext<EffectTrigger.TurnEnd>, pet: Pet, stacks: number) => void
}

export function definePartnerGems(input: readonly PartnerGem[]) {
  const registry = new Map<string, PartnerGem>()
  for (const g of input) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(g.id) ||
      Object.hasOwn(Object.prototype, g.id) ||
      registry.has(g.id) ||
      !g.name.trim() ||
      !(g.powerPercent || g.beforeMultiHit || g.afterCast || g.turnEnd || Object.keys(g.effects ?? {}).length)
    )
      throw Error('Invalid partner gem: ' + g.id)
    registry.set(g.id, Object.freeze({ ...g }))
  }
  function resolve(counts: Member['partnerGems']) {
    const exclusive = new Set<string>()
    return Object.keys(counts ?? {})
      .sort()
      .map(key => {
        const gem = registry.get(key)
        const n = counts![key]
        if (!gem || !Number.isSafeInteger(n) || n <= 0 || (gem.unique && n > 1))
          throw Error('Invalid partner gem stack: ' + key)
        if (gem.exclusive) {
          if (exclusive.has(gem.exclusive)) throw Error('Conflicting partner gems: ' + key)
          exclusive.add(gem.exclusive)
        }
        return { gem, n }
      })
  }
  function allows(member: Member, key: string) {
    return !resolve(member.partnerGems).some(({ gem }) => gem.excludesSkills?.includes(key))
  }
  function previewRage(stacks: ReturnType<typeof resolve>, move: Move, skills: readonly Move[]) {
    return stacks.reduce(
      (sum, { gem, n }) => sum + (gem.rageDelta && gem.accepts(skills) ? gem.rageDelta(move) * n : 0),
      0,
    )
  }
  function rewards(index: ContentIndex, benefits?: (run: Run) => Benefits): Reward[] {
    const moves = (member: Member) => member.skills.map(key => index.getSkill(key))
    function canEquip(gem: PartnerGem, m: Member, run: Run) {
      if (gem.unique && m.partnerGems?.[gem.id]) return false
      if (gem.exclusive && resolve(m.partnerGems).some(row => row.gem.exclusive === gem.exclusive)) return false
      if (gem.excludesSkills?.some(k => m.gems[k]?.length)) return false
      return gem.accepts(moves(m)) && (!gem.available || gem.available(m, index, benefits?.(run)))
    }
    return [...registry.values()].map(gem => ({
      id: 'partner.' + gem.id,
      category: 'gem',
      title: gem.name + '宝石',
      detail: gem.detail ?? gem.describe(1, []),
      rarity: gem.rarity,
      partnerGem: {
        id: gem.id,
        validate(m: Member) {
          resolve(m.partnerGems)
          if (gem.excludesSkills?.some(k => m.gems[k]?.length))
            throw Error('Incompatible skill and partner gem: ' + gem.id)
        },
        describe(m, n) {
          const skills = moves(m)
          return gem.accepts(skills) ? (gem.preview?.(m, index, n) ?? gem.describe(n, skills)) : '当前配招未生效'
        },
      },
      targets: run => run.team.filter(m => canEquip(gem, m, run)).map(m => m.id),
      bind: {
        mode: 'single',
        group: key => 'partner/' + gem.id + '/' + key,
        accepts: (run, key) => run.team.some(m => m.id === key && gem.accepts(moves(m))),
      },
      apply(c, target) {
        const team = c.run.team.map(m => {
          if (m.id !== target) return m
          if (!canEquip(gem, m, c.run)) throw Error('Ineligible partner gem: ' + gem.id)
          const n = (m.partnerGems?.[gem.id] ?? 0) + 1
          return { ...m, partnerGems: { ...m.partnerGems, [gem.id]: n } }
        })
        return { ...c, run: { ...c.run, team } }
      },
    }))
  }
  return { resolve, rewards, allows, previewRage }
}

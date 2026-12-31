import { flashReady, thunderDuel, thunderFlash } from '@arcadia-eternity/expedition-assets/battle/standard/thunderDuel'
import { GameRng, type BattlePolicy } from '@arcadia-eternity/battle/engine'
import { BattleMessageType, type BattleMessage } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { discoverHeldItems } from '../profile/itemDiscoveries'
import type { EncounterRules } from '../run/encounters'
import type { Run, Encounter, Journey } from '../run/state'
import { tactics } from './tactics'

const fallback = tactics('wild')
export const thunderPolicy: BattlePolicy = {
  decide(ctx) {
    const flash = ctx.actions.find(action => ctx.skill(action)?.baseId === thunderFlash)
    if (!flash) return fallback.decide(ctx)
    // Joint candidates are generated before the ordinary turn's cooldown check.
    const mark = ctx.self.active.marks.find(m => m.isActive && m.baseId === thunderDuel)
    if (!mark || flashReady(ctx.turn, mark.stack)) return flash
    const actions = ctx.actions.filter(action => action !== flash)
    return actions.length ? fallback.decide({ ...ctx, actions }) : flash
  },
}

export function thunderBattle(encounter: Encounter, interval: 1 | 3): EncounterRules {
  return {
    policy: thunderDuel,
    openingRage: 0,
    lead: { extraSkills: [thunderFlash], marks: [{ baseId: thunderDuel, stack: interval }] },
    overlay: { caster: encounter.enemies[0].id, skill: thunderFlash, kind: 'thunder-shout' },
  }
}

// Draw the gem first, so extra sockets do not increase its odds.
export function grantThunderGem(content: ExpeditionContent, current: Journey, survivor: string) {
  const { run } = current
  const pool = content.rewards.items.flatMap(item => {
    if (item.rarity !== 'legendary' || (!item.gem && !item.partnerGem) || item.id === 'aim.haste') return []
    const targets = (item.validTargets?.(current, content) ?? item.targets(run)).filter(
      t => !item.offerWhen || item.offerWhen(t),
    )
    if (!targets.length) return []
    const owned = run.team.some(m =>
      item.partnerGem ? m.partnerGems?.[item.partnerGem.id] : m.gems[item.gem!.id]?.length,
    )
    return [{ item, targets, owned }]
  })
  if (!pool.length) return current
  const fresh = pool.filter(entry => !entry.owned)
  const rng = new GameRng(JSON.stringify([run.seed, run.serial, 'thunder-rescue']))
  const pick = <T>(choices: readonly T[]) => choices[rng.nextInt(0, choices.length - 1)]
  const { item, targets } = pick(fresh.length ? fresh : pool)
  const owners = [...new Set(targets.map(t => t.split('/')[0]))]
  const owner = owners.includes(survivor) ? survivor : pick(owners)
  const target = pick(targets.filter(t => t.split('/')[0] === owner))
  const next = item.apply(current, target, content.rewards.benefits(run), content)
  return { ...next, profile: discoverHeldItems(next.profile, next.run) }
}

// Inspect the resolved hit, before a revival or the post-duel heal changes HP.
export function observeThunderRescue(run: Run, ray: string) {
  let survivor: string | undefined
  return {
    observe(message: BattleMessage) {
      if (survivor || (message.type !== BattleMessageType.Damage && message.type !== BattleMessageType.DamageFail))
        return
      const hit = message.data.result
      if (!hit || hit.origin.trigger !== 'skill' || hit.origin.petId !== ray || hit.origin.skillId !== thunderFlash)
        return
      // Prevention and conversion to healing count. A miss has no damage proposal.
      if (hit.status === 'failed' || hit.hpBefore <= 0 || hit.hpAfter <= 0) return
      if (run.team.some(m => m.id === hit.targetId)) survivor = hit.targetId
    },
    settle(content: ExpeditionContent, current: Journey) {
      return survivor ? grantThunderGem(content, current, survivor) : current
    },
  }
}

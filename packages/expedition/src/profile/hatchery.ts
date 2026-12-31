import { GameRng } from '@arcadia-eternity/battle/engine'
import { individualValueSpread, StatType } from '@arcadia-eternity/const'
import { defineAction } from '@arcadia-eternity/battle/systems'
import { z } from 'zod'
import {
  capacity,
  count,
  eggIvFloor,
  eggFocus,
  type EggFocus,
  hatchWins,
  id,
  machine,
  moveDenominator,
  pulls,
  resolveRoll,
  rotatedTarget,
  trainerEggDenominator,
  voucher,
  type Tier,
  type Egg,
} from './eggs'
import { collect, type Profile, type Acquisition } from './profile'
import type { ExpeditionContent, Family } from '../content'
import { initialFamilies } from '../standard/departure'
import type { Encounter } from '../run/state'

function pick<T>(rng: GameRng, values: readonly T[]) {
  if (!values.length) throw Error('Empty pool')
  return values[rng.nextInt(0, values.length - 1)]
}

function weighted(rng: GameRng, pool: readonly Family[], content: ExpeditionContent) {
  const weight = (f: Family) => f.egg!.weight * Math.round(Math.sqrt(content.branchForms(f.id)?.length ?? 1))
  let n: number = rng.nextInt(
    1,
    pool.reduce((total, f) => total + weight(f), 0),
  )
  for (const f of pool) {
    n -= weight(f)
    if (n <= 0) return f
  }
  throw Error('Empty egg pool')
}

function stream(p: Profile, serial: number, phase: string) {
  return new GameRng(JSON.stringify(['hatchery', p.seed, serial, phase]))
}

export function canHatchEgg(content: ExpeditionContent, profile: Profile, egg: Egg) {
  if (!egg.target) return egg.source !== 'candy' && egg.source !== 'trainer'
  const offer = content.find(egg.target)?.egg
  return offer?.tier === egg.tier && (!offer.requiresCollection || !!profile.collection[egg.target])
}

export function createHatchery(content: ExpeditionContent) {
  const pools = new Map<Tier, Family[]>()
  for (const f of content.families)
    if (f.egg) {
      const pool = pools.get(f.egg.tier) ?? []
      pool.push(f)
      pools.set(f.egg.tier, pool)
    }
  for (const t of Object.keys(hatchWins) as Tier[])
    if (!pools.get(t)?.some(f => !f.egg!.requiresCollection)) throw Error('Missing egg pool: ' + t)
  const eligible = (tier: Tier, profile?: Profile) =>
    pools.get(tier)!.filter(f => !f.egg!.requiresCollection || profile?.collection[f.id])
  const banner = (day: number, profile?: Profile) =>
    rotatedTarget(
      content.revision,
      eligible('legendary', profile).map(f => f.id),
      day,
    )
  const draw = defineAction(
    'eggs.draw',
    z.tuple([machine, voucher, count]),
    (p: Profile, m, v, day): Profile => {
      let misses = p.misses
      const eggs = [...p.eggs]
      for (let i = 0; i < pulls[v]; i++) {
        const serial = p.serial + i
        const rng = stream(p, serial, 'roll')
        const result = resolveRoll(rng.nextInt(0, 255), m, misses, v === 'gold' && i === 0)
        misses = result.misses
        eggs.push({
          serial,
          tier: result.tier,
          remaining: hatchWins[result.tier],
          source: m,
          ...(result.featured ? { target: banner(day, p) } : {}),
        })
      }
      return { ...p, serial: p.serial + pulls[v], tickets: { ...p.tickets, [v]: p.tickets[v] - 1 }, misses, eggs }
    },
    { canExecute: (p, _m, v) => p.tickets[v] > 0 && p.eggs.length + pulls[v] <= capacity },
  )

  function targetedEgg(p: Profile, target: string, source: 'candy' | 'trainer', focus?: EggFocus): Profile {
    const tier = content.family(target).egg!.tier
    return {
      ...p,
      serial: p.serial + 1,
      eggs: [
        ...p.eggs,
        { serial: p.serial, source, tier, remaining: hatchWins[tier], target, ...(focus && { focus }) },
      ],
    }
  }

  function trainerDrop(p: Profile, encounter: Encounter, battle: string): Profile {
    if (!encounter.trainer || p.eggs.length >= capacity) return p
    const target = initialFamilies.find(id => encounter.enemies.some(m => content.forSpecies(m.species)?.id === id))
    if (!target) return p
    const { egg: offer, archived } = content.family(target)
    if (archived || !offer || (offer.requiresCollection && !p.collection[target])) return p
    // Novices share a name across regions. Track the guarantee by partner line across runs.
    const marker = 'trainer-egg/' + target
    const repeat = p.defeated.includes(marker)
    if (repeat) {
      const rng = new GameRng(JSON.stringify(['trainer-egg', battle, target]))
      if (rng.nextInt(1, trainerEggDenominator) !== 1) return p
    }
    const rewarded = targetedEgg(p, target, 'trainer')
    return repeat ? rewarded : { ...rewarded, defeated: [...p.defeated, marker] }
  }

  const exchange = defineAction(
    'eggs.exchange',
    z.tuple([id, eggFocus.optional()]),
    (p: Profile, family: string, focus?: EggFocus): Profile => {
      const offer = content.family(family).egg!
      const entry = p.collection[family]
      return {
        ...targetedEgg(p, family, 'candy', focus),
        collection: { ...p.collection, [family]: { ...entry, candy: entry.candy - offer.candy } },
      }
    },
    {
      canExecute: (p, family) => {
        const target = content.find(family)
        const offer = !target?.archived && target?.egg
        return !!offer && p.eggs.length < capacity && p.collection[family]?.candy >= offer.candy
      },
    },
  )

  // Keep the original roll for the tier and the hidden move RNG stream.
  // Never cross tiers when every matching nature is already known.
  function hatchNature(p: Profile, e: Egg, family: string, rolled: string) {
    if (e.source !== 'candy') return rolled
    const { doubleBoost, regular } = content.wildNaturePools
    const pool = doubleBoost.includes(rolled) ? doubleBoost : regular
    const focus = e.focus
    const matches = focus ? pool.filter(n => content.index.getNature(n).multipliers[focus] > 1) : pool
    const candidates = matches.length ? matches : pool
    const known = p.collection[family]?.natures
    const fresh = candidates.filter(n => !known?.includes(n))
    const options = fresh.length ? fresh : candidates
    return options.includes(rolled) ? rolled : pick(stream(p, e.serial, 'nature'), options)
  }

  function hatch(p: Profile, e: Egg) {
    const rng = stream(p, e.serial, 'hatch')
    const t = e.tier
    const track = !e.target && t !== 'special' && t !== 'common' ? t : undefined
    const pool = eligible(t, p)
    const unseen = track && p.duplicates[track] >= 9 ? pool.filter(f => !p.collection[f.id]) : []
    // Keep the serial, progress and nature focus of retired candy eggs. Resolve
    // only at hatch time so synced saves still agree on the original target.
    const target = e.target ? content.family(e.target) : undefined
    const f = target && !target.archived ? target : weighted(rng, unseen.length ? unseen : pool, content)
    const ivs = individualValueSpread(0)
    for (const stat of Object.values(StatType)) ivs[stat] = Math.max(rng.nextInt(0, 31), rng.nextInt(0, 31))
    const available = Object.values(StatType).filter(stat => ivs[stat] < 31)
    if (available.length) {
      const bonus = stream(p, e.serial, 'aptitude')
      const stat = pick(bonus, available)
      ivs[stat] = bonus.nextInt(Math.max(eggIvFloor[t], ivs[stat] + 1), 31)
    }
    const denom = moveDenominator[e.source === 'legendary' ? 'normal' : 'boosted'][t]
    // Roll the branch before rarity so a rare move on one form cannot bias the family.
    const branches = content.branchForms(f.id)
    const form = branches && pick(rng, branches)
    const eligibleMove = (k: string) => !content.trial(k)?.exclusive && (!form || content.canInherit(form, k))
    const rare = f.rare.filter(eligibleMove)
    const common = f.common.filter(eligibleMove)
    const hidden = rare.length && (!common.length || rng.nextInt(1, denom) === 1) ? rare : common
    const pet: Acquisition = {
      family: f.id,
      ivs,
      nature: hatchNature(p, e, f.id, pick(rng, content.natures)),
      ...(hidden.length ? { hidden: pick(rng, hidden) } : {}),
    }
    const duplicates = track
      ? { ...p.duplicates, [track]: p.collection[f.id] ? p.duplicates[track] + 1 : 0 }
      : p.duplicates
    return { pet, profile: collect(content, { ...p, duplicates }, pet, 'hatch') }
  }

  function victory(p: Profile, steps = 1) {
    if (!Number.isSafeInteger(steps) || steps < 1) throw Error('Invalid incubation')
    const eggs: Egg[] = []
    const hatched: Acquisition[] = []
    let profile = { ...p, wins: p.wins + 1, eggs }
    for (const e of p.eggs) {
      // A saved target can leave its pool. Keep the promise and progress until it returns.
      if (!canHatchEgg(content, profile, e)) eggs.push(e)
      else if (e.remaining > steps) eggs.push({ ...e, remaining: e.remaining - steps })
      else {
        const result = hatch(profile, e)
        profile = result.profile
        hatched.push(result.pet)
      }
    }
    return { profile, hatched }
  }
  return { banner, draw, exchange, trainerDrop, victory }
}

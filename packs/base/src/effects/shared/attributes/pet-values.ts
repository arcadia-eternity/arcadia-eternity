import { targets, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'

type CombatStat = 'atk' | 'def' | 'spa' | 'spd' | 'spe'

// Older singles hosts expose the cap only on the player.
export function rageCap(pet: Pet) {
  return pet.maxRage ?? pet.owner!.maxRage
}

function petValues(target: Selector<Pet>) {
  const maxHp = target.select(pet => pet.stat.maxHp).first()
  return {
    rage: target.select(pet => pet.currentRage).first(),
    maxRage: target.select(rageCap).first(),
    hp: target.select(pet => pet.currentHp).first(),
    maxHp,
    hpBelowFraction: (denominator: number) =>
      target.condition((_, pets) => pets.some(pet => pet.currentHp * denominator < pet.stat.maxHp)),
    maxHpDividedBy: (divisor: number) => maxHp.map(hp => Math.floor(hp / divisor)),
    maxHpTimes: (ratio: number) => maxHp.map(hp => Math.floor(hp * ratio)),
    stat: (stat: CombatStat) => target.first().attribute(stat),
    statWithoutStages: (stat: CombatStat) => target.first().attribute(stat, { ignoreStageStrategy: 'all' }),
    level: target.select(pet => pet.level).first(),
    height: target.first().attribute('height'),
    weight: target.first().attribute('weight'),
    hasGender: (gender: 'Male' | 'Female' | 'NoGender' | 'Fusion') =>
      target.condition((_, pets) => pets.some(pet => pet.gender === gender)),
  }
}

export const ownerPetValues = petValues(targets.ownerPet)
export const opponentActiveValues = petValues(targets.opponentActive)

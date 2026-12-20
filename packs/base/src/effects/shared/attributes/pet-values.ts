import { targets, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'

type CombatStat = 'atk' | 'def' | 'spa' | 'spd' | 'spe'

function petValues(target: Selector<Pet>) {
  const maxHp = target.select(pet => pet.stat.maxHp).first()
  return {
    hp: target.select(pet => pet.currentHp).first(),
    maxHp,
    maxHpDividedBy: (divisor: number) => maxHp.map(hp => Math.floor(hp / divisor)),
    maxHpTimes: (ratio: number) => maxHp.map(hp => Math.floor(hp * ratio)),
    stat: (stat: CombatStat) => target.first().attribute(stat),
    statWithoutStages: (stat: CombatStat) => target.first().attribute(stat, { ignoreStageStrategy: 'all' }),
    level: target.select(pet => pet.level).first(),
    height: target.select(pet => pet.height).first(),
    weight: target.select(pet => pet.weight).first(),
    hasGender: (gender: 'Male' | 'Female' | 'NoGender' | 'Fusion') =>
      target.condition((_, pets) => pets.some(pet => pet.gender === gender)),
  }
}

export const ownerPetValues = petValues(targets.ownerPet)
export const opponentActiveValues = petValues(targets.opponentActive)

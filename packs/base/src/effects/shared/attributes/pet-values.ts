import { targets, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'

function petValues(target: Selector<Pet>) {
  const maxHp = target.select(pet => pet.stat.maxHp).first()
  return {
    hp: target.select(pet => pet.currentHp).first(),
    maxHp,
    maxHpDividedBy: (divisor: number) => maxHp.map(hp => Math.floor(hp / divisor)),
    maxHpTimes: (ratio: number) => maxHp.map(hp => Math.floor(hp * ratio)),
    stat: (stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe') => target.select(pet => pet.stat[stat]).first(),
    level: target.select(pet => pet.level).first(),
    height: target.select(pet => pet.height).first(),
    weight: target.select(pet => pet.weight).first(),
    hasGender: (gender: 'Male' | 'Female' | 'NoGender') =>
      target.condition((_, pets) => pets.some(pet => pet.gender === gender)),
  }
}

export const ownerPetValues = petValues(targets.ownerPet)
export const opponentActiveValues = petValues(targets.opponentActive)

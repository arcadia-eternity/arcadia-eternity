import type { InitialMark } from '@arcadia-eternity/battle/engine'

export interface Benefits {
  relayStages?: boolean
  statusRefund?: boolean
  extraPickChance?: number
  lastFlame?: boolean
  firstPriority?: boolean
  knockout?: boolean
  revive?: boolean
  rageDiscount?: boolean
  prismChance?: number
  genesis?: boolean

  incomePercent: number
  discountPercent: number
  capturePoints: number
  incubation: number
  freeSlots: number
  refundPercent: number
  lockQuality: boolean
  shelfSlots: number
  defeatIncome: number
  effortPercent: number
  sharePoints: number
  experiencePercent: number
  levelBonus: number
  emblemWeight: number
  mapRoutes: boolean
  scan: boolean
  hiddenChance: number
  restPercent: number
  revivals: number
  relayRage: number
  openingRage: number
  openingCost: number
  leadMarks: InitialMark[]
  wildDoubleMultiplier: number
  scoutUntil?: number
  freeReroll?: boolean
  preserve?: boolean
  treasure?: boolean
  forfeit?: boolean
  gemRefinePercent: number
  discovery: number
  healPercent: number
  firstSwitchHeal: number
  switchRefund: number
  shieldPercent: number
  flatHp: number
  emblemHp: number
  starChance: number
  extraRecall: number
}

export function emptyBenefits(): Benefits {
  return {
    incomePercent: 0,
    discountPercent: 0,
    capturePoints: 0,
    incubation: 0,
    freeSlots: 0,
    refundPercent: 0,
    lockQuality: false,
    shelfSlots: 0,
    defeatIncome: 0,
    effortPercent: 0,
    sharePoints: 0,
    experiencePercent: 0,
    levelBonus: 0,
    emblemWeight: 0,
    mapRoutes: false,
    scan: false,
    hiddenChance: 0,
    restPercent: 0,
    revivals: 0,
    relayRage: 0,
    openingRage: 0,
    openingCost: 0,
    leadMarks: [],
    wildDoubleMultiplier: 1,
    gemRefinePercent: 0,
    discovery: 0,
    healPercent: 0,
    firstSwitchHeal: 0,
    switchRefund: 0,
    shieldPercent: 0,
    flatHp: 0,
    emblemHp: 0,
    starChance: 0,
    extraRecall: 0,
  }
}

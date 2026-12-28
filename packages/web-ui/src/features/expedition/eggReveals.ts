import type { Profile } from '@arcadia-eternity/expedition'

export function newDraws(profile: Profile, previousSerial: number) {
  return profile.eggs.filter(
    egg =>
      egg.serial >= previousSerial &&
      egg.serial < profile.serial &&
      (egg.source === 'moves' || egg.source === 'legendary'),
  )
}

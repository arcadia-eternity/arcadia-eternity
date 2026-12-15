import type { Battle } from './battle'
import type { Player } from './player'
import { GameRng, type RngState } from './rng'

const streams = new WeakMap<Battle, [GameRng, GameRng]>()

export function initializeDecisionRng(battle: Battle, seed: string | number, saved?: [RngState, RngState]) {
  if (saved !== undefined && (!Array.isArray(saved) || saved.length !== 2))
    throw new Error('Invalid decision RNG state')
  function stream(seat: number) {
    const key = `${seed}/ai/${seat}`
    if (saved === undefined) return new GameRng(key)
    if (saved[seat]?.seed !== key) throw new Error('Invalid decision RNG seed')
    return GameRng.fromState(saved[seat])
  }
  const pair: [GameRng, GameRng] = [stream(0), stream(1)]
  streams.set(battle, pair)
  return pair
}

export function decisionRngState(battle: Battle): [RngState, RngState] | undefined {
  const pair = streams.get(battle)
  if (pair) return [pair[0].getState(), pair[1].getState()]
}

export function decisionRandomInt(battle: Battle, player: Player, min: number, max: number) {
  const pair = streams.get(battle) ?? initializeDecisionRng(battle, battle.rngSeed ?? 0)
  return pair[player === battle.playerA ? 0 : 1].nextInt(min, max)
}

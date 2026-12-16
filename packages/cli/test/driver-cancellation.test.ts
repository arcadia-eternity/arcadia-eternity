import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { legacyNatures, type BattleState, type PlayerSelection } from '@arcadia-eternity/const'
import type { BattleRuntimeSnapshot } from '@arcadia-eternity/interface'
import type { ContentCatalog } from '@arcadia-eternity/battle/engine'
import type { RunSpec } from '../src/application/types'
import { runBattle } from '../src/application/run'

const driver = vi.hoisted(() => ({ abort: () => {}, cleanup: vi.fn() }))
vi.mock('@arcadia-eternity/battle/host', () => ({
  // Exercise CLI cancellation at the host boundary without executing a battle.
  LocalBattleSystem: class {
    private accepted?: (input: { selection: PlayerSelection; turn: number; phase: string }) => void
    private finish = () => {}
    constructor(private readonly battle: { getState(): BattleState }) {}
    BattleEvent() {
      return () => {}
    }
    onInputAccepted(callback: typeof this.accepted) {
      this.accepted = callback
      return () => {}
    }
    async getState() {
      return this.battle.getState()
    }
    async createRuntimeSnapshot() {
      return {}
    }
    async getInitialFingerprint() {
      return { boundary: 'initial' }
    }
    async restoreRuntimeSnapshot() {}
    async ready() {}
    waitForCompletion() {
      return new Promise<void>(resolve => {
        this.finish = resolve
      })
    }
    async waitForPendingDecision() {
      return {
        turn: 1,
        phase: 'SELECTION_PHASE',
        selections: [[{ player: this.battle.getState().players[0].id, type: 'do-nothing' }], []],
      }
    }
    async canExecute(selection: PlayerSelection) {
      return selection.type === 'do-nothing' && selection.player === this.battle.getState().players[0].id
    }
    async submitAction(selection: PlayerSelection) {
      this.accepted?.({ selection, turn: 1, phase: 'SELECTION_PHASE' })
      driver.abort()
    }
    async cleanup() {
      driver.cleanup()
      this.finish()
    }
  },
}))

it('returns a cancelled replay and cleans up when interrupted with recorded inputs remaining', async () => {
  const controller = new AbortController()
  driver.abort = () => controller.abort()
  driver.cleanup.mockClear()
  const fixture = JSON.parse(
    readFileSync(new URL('../../battle/test/fixtures/official-switch.input.json', import.meta.url), 'utf8'),
  )
  const spec: RunSpec = { teams: fixture.teams, seed: 'cancel', maxTurns: 10, maxActions: 20, teamSelection: false }
  const state = {
    currentTurn: 1,
    players: ['a', 'b'].map(id => ({ id, rage: 0, activePet: '', team: [] })),
  } as unknown as BattleState
  const content = {
    getSkill: (id: string) => ({ id }),
    getSpecies: (id: string) => ({
      id,
      learnable_skills: ['skill_hunzhuoshuiyu', 'skill_qili', 'skill_shuipao', 'skill_paida'].map(skill_id => ({
        skill_id,
        level: 1,
      })),
    }),
    getNature: (id: string) => legacyNatures().find(nature => nature.id === id),
    withSkillParameters: async () => content,
    parsePlayers: () => [],
    createBattle: () => ({ getState: () => state }),
  } as unknown as ContentCatalog
  const input = { turn: 1, phase: 'SELECTION_PHASE', seat: 0, type: 'do-nothing' as const }
  const run = await runBattle(content, spec, {
    signal: controller.signal,
    replay: { initial: {} as BattleRuntimeSnapshot, inputs: [input, input] },
  })
  expect(run.result).toMatchObject({ status: 'cancelled', reason: 'INTERRUPTED', winner: null, actions: 1 })
  expect(run.inputs).toEqual([input])
  expect(driver.cleanup).toHaveBeenCalledOnce()
})

import { BattleMessageType, type BattleMessage, type MarkMessage } from '@arcadia-eternity/const'
import { ConsoleUI } from '@arcadia-eternity/console'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { expect, it, vi } from 'vitest'

it('renders timed zero, persistent, and legacy mark updates in the terminal', async () => {
  let emit!: (message: BattleMessage) => void
  const consoleUI = new ConsoleUI({
    BattleEvent: (callback: typeof emit) => {
      emit = callback
      return () => {}
    },
    onTimerEvent: () => () => {},
  } as unknown as IBattleSystem)
  consoleUI.battleState.players = []
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const legacy = {
    id: 'test-mark' as MarkMessage['id'],
    baseId: 'test' as MarkMessage['baseId'],
    stack: 1,
    duration: -1,
    isActive: true,
    config: {},
  }
  const clock = { kind: 'petAction', bind: 'owner' } as const
  try {
    for (const mark of [
      { ...legacy, durationClock: clock, config: { persistent: false } },
      { ...legacy, duration: 0, config: { persistent: false } },
      { ...legacy, duration: 3, durationClock: clock, config: { persistent: true } },
      legacy,
      { ...legacy, duration: 3 },
      { ...legacy, duration: 2, durationClock: { kind: 'petAction', bind: 'source' } as const },
      { ...legacy, duration: 2, durationClock: { kind: 'playerAction', bind: 'source' } as const },
    ]) {
      emit({
        type: BattleMessageType.MarkUpdate,
        battleId: 'terminal-test',
        data: { target: 'battle', mark },
        stateDelta: undefined,
      })
    }
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(7))
    expect(log.mock.calls.map(([message]) => String(message).split('，').at(-1))).toEqual([
      '剩余 初始目标精灵行动机会 0 次',
      '剩余 0 回合',
      '持续生效',
      '持续生效',
      '剩余 3 回合',
      '剩余 施加方玩家行动机会 2 次',
      '剩余 施加方玩家行动机会 2 次',
    ])
  } finally {
    log.mockRestore()
    consoleUI.cleanup()
  }
})

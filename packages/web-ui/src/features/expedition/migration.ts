import type { readCheckpoint } from '@arcadia-eternity/expedition'

export function migrationWarning(losses: ReturnType<typeof readCheckpoint>['losses']) {
  const messages = {
    runs: '无法恢复的探索存档将被移除。',
    history: '无法恢复的远征履历将被移除。',
    battle: '进行中的战斗将从本场开局重新开始。',
  }
  return losses.map(key => messages[key]).join('')
}

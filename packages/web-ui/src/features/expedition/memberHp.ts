import { effectiveIvs, type Member } from '@arcadia-eternity/expedition'
import type { useGameDataStore } from '@/stores/gameData'
import { buildStatSteps } from '@/utils/teamBuildComparison'

export function memberHpLabel(member: Member, data: ReturnType<typeof useGameDataStore>) {
  const maxHp = buildStatSteps({ ...member, ivs: effectiveIvs(member) }, data, ['hp']).hp?.total
  if (maxHp === undefined) return 'HP —'

  const currentHp = member.hp === 0 ? 0 : Math.max(1, Math.round(maxHp * member.hp))
  return `HP ${currentHp}/${maxHp}`
}

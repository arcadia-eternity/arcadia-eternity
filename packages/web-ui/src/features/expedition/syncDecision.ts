import type { Checkpoint, ExpeditionContent } from '@arcadia-eternity/expedition'
import type { CloudPreview } from './cloud'
import { advancesProgress, isFresh, mergeProgress, sameProgress } from './progress'
import { matchesVersion, type Base } from './syncBase'

type Plan =
  | { decision: 'idle' | 'equal' | 'conflict' | 'unbound' | 'upload' | 'download' }
  | { decision: 'merge'; merged: Checkpoint }

// Revision and ancestry prove which cloud branch we are looking at. Only
// migrated game state determines whether either side has made progress.
export function decideSync(
  content: ExpeditionContent,
  base: Base | null | 'conflict',
  local: Checkpoint,
  preview: CloudPreview,
): Plan {
  const { remote, version, verifyLineage, ancestors } = preview
  if (base === 'conflict') return { decision: 'conflict' }
  if (!remote || !version) {
    if (base || version) return { decision: 'conflict' }
    if (isFresh(content, local)) return { decision: 'idle' }
    return { decision: local.owner.platform === 'toy' ? 'upload' : 'unbound' }
  }
  if (!base) {
    if (sameProgress(local, remote)) return { decision: 'equal' }
    return { decision: isFresh(content, local) ? 'download' : 'conflict' }
  }
  const { reference, save } = base
  const exact = matchesVersion(reference, version)
  const distance = version.revision - reference.revision
  if (
    remote.campaign.profile.seed !== reference.seed ||
    (!exact && (distance <= 0 || (verifyLineage && ancestors?.[distance - 1] !== reference.fingerprint)))
  )
    return { decision: 'conflict' }
  if (sameProgress(local, remote)) return { decision: exact && base.linked ? 'idle' : 'equal' }
  if (exact || sameProgress(save, remote)) return { decision: advancesProgress(save, local) ? 'upload' : 'conflict' }
  if (sameProgress(save, local)) return { decision: advancesProgress(save, remote) ? 'download' : 'conflict' }
  const merged = mergeProgress(content, { ...save, owner: local.owner }, local, { ...remote, owner: local.owner })
  return merged ? { decision: 'merge', merged } : { decision: 'conflict' }
}

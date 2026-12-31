import {
  validEggTarget,
  checkpointForWrite,
  readCheckpoint,
  type Checkpoint,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'

export const maxSaveFileBytes = 32 * 1024 * 1024

export class SaveFileError extends Error {}

export function serializeSaveFile(save: Checkpoint, layout: 'pretty' | 'compact' = 'pretty') {
  return JSON.stringify(checkpointForWrite(save), null, layout === 'pretty' ? 2 : 0)
}

export function saveFileBlob(save: Checkpoint, limit = maxSaveFileBytes) {
  const file = (layout: 'pretty' | 'compact') =>
    new Blob([serializeSaveFile(save, layout)], { type: 'application/json;charset=utf-8' })
  const pretty = file('pretty')
  return pretty.size <= limit ? pretty : file('compact')
}

export function parseSaveFile(content: ExpeditionContent, text: string) {
  const input: unknown = JSON.parse(text)
  if (!input || typeof input !== 'object' || !('owner' in input)) throw Error('Invalid save file')
  const loaded = readCheckpoint(content, input.owner as Checkpoint['owner'], input)
  const { profile } = loaded.save.campaign
  const blocked = profile.eggs.find(egg => !validEggTarget(content, profile, egg))
  if (blocked) throw new SaveFileError(`精元蛋 #${blocked.serial + 1} 在当前版本无法孵化，未导入存档`)
  return loaded
}

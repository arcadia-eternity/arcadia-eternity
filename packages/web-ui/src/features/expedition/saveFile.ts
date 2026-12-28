import {
  checkpointForWrite,
  readCheckpoint,
  type Checkpoint,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'

export function serializeSaveFile(save: Checkpoint, layout: 'pretty' | 'compact' = 'pretty') {
  return JSON.stringify(checkpointForWrite(save), null, layout === 'pretty' ? 2 : 0)
}

export function parseSaveFile(content: ExpeditionContent, text: string) {
  const input: unknown = JSON.parse(text)
  if (!input || typeof input !== 'object' || !('owner' in input)) throw Error('Invalid save file')
  return readCheckpoint(content, input.owner as Checkpoint['owner'], input)
}

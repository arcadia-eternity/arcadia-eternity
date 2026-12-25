import { readCheckpoint, type Checkpoint, type ExpeditionContent } from '@arcadia-eternity/expedition'

export function serializeSaveFile(save: Checkpoint) {
  return JSON.stringify(save, null, 2)
}

export function parseSaveFile(content: ExpeditionContent, text: string) {
  const input: unknown = JSON.parse(text)
  if (!input || typeof input !== 'object' || !('owner' in input)) throw Error('Invalid save file')
  return readCheckpoint(content, input.owner as Checkpoint['owner'], input)
}

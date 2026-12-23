import type { MediaDistribution } from '../src/services/mediaDistribution'
import type { MediaResource } from '../src/services/mediaRegistry'

export function buildMediaDistribution<T extends MediaResource>(
  directory: string,
  rows: T[],
  profile: unknown,
  encode: (row: T) => Promise<Uint8Array>,
): Promise<MediaDistribution>

import recipe from '../../../../expedition/standard-packages.json' with { type: 'json' }

// These releases predate mandatory HTTP digests. Pin their missing hashes in
// the client release, leaving both the npm archive and installed catalog intact.
const media: Readonly<Record<string, string>> = recipe.media
// The published filename omits the original client's variant suffix.
const soundCorrections: Readonly<Record<string, string>> = {
  'northern-spirit-beasts-community:sfx-13103': 'https://seer2-resource.yuuinih.com/sound/skill/13103_0.mp3',
}
export function releaseMedia<T extends { id: string; kind: string; source: string; sha256?: string }>(
  rows: readonly T[],
  namespace = '',
  updateSound?: (source: string, corrected: string) => void,
): T[] {
  return rows.flatMap(row => {
    if (row.kind !== 'http' || row.sha256) return [row]
    const id = namespace ? namespace + ':' + row.id : row.id
    if (!Object.hasOwn(media, id)) throw Error('Missing expedition asset hash: ' + id)
    const sha256 = media[id]
    const corrected = soundCorrections[id]
    if (corrected) updateSound?.(row.source, corrected)
    return [{ ...row, sha256, source: corrected ?? row.source }]
  })
}

import recipe from '../../../../expedition/standard-packages.json' with { type: 'json' }

// These releases predate mandatory HTTP digests. Pin their missing hashes in
// the client release, leaving both the npm archive and installed catalog intact.
// The publisher's optional 13103.mp3 returns 404. Null omits only that sound.
const media: Readonly<Record<string, string | null>> = recipe.media
export function releaseMedia<T extends { id: string; kind: string; source: string; sha256?: string }>(
  rows: readonly T[],
  namespace = '',
  omitSound?: (source: string) => void,
): T[] {
  return rows.flatMap(row => {
    if (row.kind !== 'http' || row.sha256) return [row]
    const id = namespace ? namespace + ':' + row.id : row.id
    if (!Object.hasOwn(media, id)) throw Error('Missing expedition asset hash: ' + id)
    const sha256 = media[id]
    if (sha256 === null) {
      omitSound?.(row.source)
      return []
    }
    return [{ ...row, sha256 }]
  })
}

import { maxSourceBytes, validatePrebuiltEffectModule } from './validate-effect'
export { validatePrebuiltEffectModule } from './validate-effect'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import { fail } from '../works/model'

// JSON escaping may expand source bytes substantially; both the envelope and
// decoded source have independent bounds. There is no compilation/evaluation.
const maxArtifactBytes = maxSourceBytes * 6 + 1024

export async function readPrebuiltEffectModule(file: string, root: string, packageId: string) {
  const boundary = await realpath(root),
    source = await realpath(file)
  const path = relative(boundary, source),
    info = await lstat(file)
  if (
    isAbsolute(path) ||
    path === '..' ||
    path.startsWith('../') ||
    path.startsWith('..\\') ||
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.size > maxArtifactBytes
  )
    fail('NPM_ARTIFACT_FILE', packageId, 'Expected a bounded artifact file inside the captured installation')
  const bytes = await readFile(file)
  if (bytes.byteLength > maxArtifactBytes) fail('NPM_ARTIFACT_FILE', packageId, 'Effect artifact exceeds size limit')
  let value: unknown
  try {
    value = JSON.parse(bytes.toString('utf8'))
  } catch {
    return fail('NPM_ARTIFACT_INVALID', packageId, 'Malformed effect artifact JSON')
  }
  return validatePrebuiltEffectModule(value, packageId)
}

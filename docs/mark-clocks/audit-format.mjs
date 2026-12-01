import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'

export async function formatAuditSource(source, path) {
  const filepath = fileURLToPath(path)
  const config = await resolveConfig(filepath)
  return format(source, { ...config, filepath })
}

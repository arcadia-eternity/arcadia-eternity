import type { ServerEnvironmentDescriptor } from './environment'
import type { PROTOCOL_VERSION } from './version'

export interface ServerEnvironmentCatalog {
  protocolVersion: typeof PROTOCOL_VERSION
  environments: ServerEnvironmentDescriptor[]
}

export interface ServerEnvironmentResources {
  files: ServerEnvironmentDescriptor['resources']
  remote: NonNullable<ServerEnvironmentDescriptor['remoteResources']>
}

export const environmentSummaryMediaType = 'application/vnd.arcadia.summary+json'

export type ServerEnvironmentSummary = Omit<ServerEnvironmentDescriptor, 'resources' | 'remoteResources'> & {
  resourcesSha256: string
  contentSha256: string
}

export type ServerEnvironmentListing = ServerEnvironmentSummary | ServerEnvironmentDescriptor

// Environment IDs and asset hashes are validated hex digests on the wire.
// The server uses the same builders with Express route parameters.
const catalog = '/api/v1/environments'
const descriptor = <Id extends string>(id: Id) => `${catalog}/${id}` as const

export const environmentPaths = {
  catalog,
  catalogWithDoubles: `${catalog}?doubles=1`,
  versions: `${catalog}/versions`,
  descriptor,
  content: <Id extends string>(id: Id) => `${descriptor(id)}/content` as const,
  peerMaterials: <Id extends string>(id: Id) => `${descriptor(id)}/peer-materials` as const,
  resources: <Id extends string>(id: Id) => `${descriptor(id)}/resources` as const,
  asset: <Id extends string, Hash extends string>(id: Id, hash: Hash) => `${descriptor(id)}/assets/${hash}` as const,
}

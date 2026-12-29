import { nanoid } from 'nanoid'
import {
  canonical,
  BackupSchema,
  MAX_BACKUP_BYTES,
  defaultData,
  ProfileError,
  parseBackup,
  validateData,
  migrateLegacyData,
  type ProfileData,
  type ProfileBackup,
} from './schema'

// Old clients and offline CLI callers compare a single numeric revision. Start each
// new lineage in a random 51-bit range, leaving room for exact +1 updates.
const initialRevisionBase = 2 ** 52
const initialRevisionRange = 2 ** 51

function initialRevision(previous?: number) {
  const [hi, lo] = crypto.getRandomValues(new Uint32Array(2))
  const revision = initialRevisionBase + (hi & 0x7ffff) * 2 ** 32 + lo
  if (revision !== previous) return revision
  return initialRevisionBase + ((revision - initialRevisionBase + initialRevisionRange / 2) % initialRevisionRange)
}

function damagedRevision(raw: string): number | undefined {
  try {
    return JSON.parse(raw)?.current?.revision
  } catch {
    return undefined
  }
}

export function validateProfileRevision(expected: ProfileExpectation, revision: number) {
  if (!Number.isSafeInteger(revision)) throw new ProfileError('REVISION_CONFLICT')
  if (typeof expected === 'number') {
    if (revision !== expected + 1) throw new ProfileError('REVISION_CONFLICT')
    return
  }
  if (revision < initialRevisionBase || revision >= initialRevisionBase + initialRevisionRange)
    throw new ProfileError('REVISION_CONFLICT')
  if (expected && 'corrupt' in expected && revision === damagedRevision(expected.corrupt))
    throw new ProfileError('REVISION_CONFLICT')
}

function incrementRevision(revision: number) {
  if (!Number.isSafeInteger(revision + 1)) throw new ProfileError('REVISION_CONFLICT')
  return revision + 1
}

export interface ProfileSnapshot {
  revision: number
  data: ProfileData
}
export interface Envelope {
  version: 2
  current: ProfileSnapshot
  recovery: ProfileSnapshot | null
}
export type ProfileExpectation = number | null | { corrupt: string } | { legacy: string }
export interface ProfileStorage {
  readRaw(): Promise<string | null>
  read(): Promise<Envelope | null>
  /** Compare and publish in one transaction. A null expectation requires empty storage. */
  commit(expected: ProfileExpectation, next: Envelope): Promise<void>
}
function readSnapshot(snapshot: ProfileSnapshot, readData = validateData): ProfileSnapshot {
  if (!snapshot || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1)
    throw new ProfileError('PROFILE_CORRUPT')
  return { revision: snapshot.revision, data: readData(snapshot.data) }
}

export async function validateEnvelope(value: unknown): Promise<Envelope> {
  try {
    if (!value || typeof value !== 'object' || !('version' in value)) throw new Error()
    if (value.version !== 2) throw new ProfileError('UNSUPPORTED_VERSION')
    const envelope = value as Envelope
    return {
      version: 2,
      current: readSnapshot(envelope.current),
      recovery: envelope.recovery === null ? null : readSnapshot(envelope.recovery),
    }
  } catch (error) {
    if (error instanceof ProfileError && error.code === 'UNSUPPORTED_VERSION') throw error
    throw new ProfileError('PROFILE_CORRUPT', '个人资料损坏，原始数据已保留')
  }
}
export class ProfileRepository {
  private plans = new Map<string, { data: ProfileData; expected: number | null }>()
  constructor(
    private storage: ProfileStorage,
    private appVersion = '4.4.1',
  ) {}
  async open() {
    const raw = await this.storage.readRaw()
    if (raw === null) return null
    let value
    try {
      value = JSON.parse(raw)
    } catch {
      throw new ProfileError('PROFILE_CORRUPT')
    }
    if (value?.version !== 1) return validateEnvelope(value)
    let next: Envelope
    try {
      const current = readSnapshot(value.current, migrateLegacyData)
      const recovery = value.recovery === null ? null : readSnapshot(value.recovery, migrateLegacyData)
      next = { version: 2, current: { ...current, revision: incrementRevision(current.revision) }, recovery }
    } catch {
      throw new ProfileError('PROFILE_CORRUPT', '旧版个人资料校验失败，原始数据已保留')
    }
    await this.storage.commit({ legacy: raw }, next)
    return next
  }
  async rawData() {
    return this.storage.readRaw()
  }
  async repair(bytes: string | Uint8Array, expectedRaw: string) {
    try {
      await this.open()
      throw new ProfileError('REVISION_CONFLICT')
    } catch (error) {
      if (!(error instanceof ProfileError) || error.code !== 'PROFILE_CORRUPT') throw error
    }
    const data = parseBackup(bytes).data
    const current = { revision: initialRevision(damagedRevision(expectedRaw)), data }
    await this.storage.commit({ corrupt: expectedRaw }, { version: 2, current, recovery: null })
    return current
  }
  async create(input: { name?: string; data?: ProfileData } = {}) {
    return this.write(input.data ?? defaultData(input.name), null, false)
  }
  async update(input: { expectedRevision: number; data: ProfileData }) {
    return this.write(input.data, input.expectedRevision, false)
  }
  private async write(data: ProfileData, expected: number | null, restore: boolean): Promise<ProfileSnapshot> {
    data = validateData(data)
    const old = await this.open()
    if ((old?.current.revision ?? null) !== expected) throw new ProfileError('REVISION_CONFLICT')
    if (old && canonical(old.current.data) === canonical(data)) return old.current
    const current = { revision: expected === null ? initialRevision() : incrementRevision(expected), data }
    await this.storage.commit(expected, {
      version: 2,
      current,
      recovery: restore ? (old?.current ?? null) : (old?.recovery ?? null),
    })
    return structuredClone(current)
  }
  async exportBackup(data?: ProfileData): Promise<ProfileBackup> {
    return (await this.prepareBackup(data)).backup
  }
  async exportBackupBytes(data?: ProfileData) {
    return (await this.prepareBackup(data)).bytes
  }
  private async prepareBackup(data?: ProfileData) {
    const selected = data ?? (await this.open())?.current.data
    if (!selected) throw new ProfileError('PROFILE_EMPTY')
    const backup: ProfileBackup = {
      format: 'arcadia.profile',
      version: 2,
      exportedAt: new Date().toISOString(),
      appVersion: this.appVersion,
      data: validateData(selected),
    }
    if (!BackupSchema.shape.appVersion.safeParse(backup.appVersion).success) throw new ProfileError('INVALID_BACKUP')
    const bytes = new TextEncoder().encode(JSON.stringify(backup))
    if (bytes.byteLength > MAX_BACKUP_BYTES) throw new ProfileError('BACKUP_TOO_LARGE')
    return { backup, bytes }
  }
  async inspectImport(bytes: string | Uint8Array) {
    const backup = parseBackup(bytes),
      old = await this.open()
    const planId = nanoid()
    this.plans.clear()
    this.plans.set(planId, { data: backup.data, expected: old?.current.revision ?? null })
    return {
      planId,
      expectedRevision: old?.current.revision ?? null,
      data: structuredClone(backup.data),
      current: old?.current ?? null,
      unchanged: old !== null && canonical(old.current.data) === canonical(backup.data),
    }
  }
  async commitImport(input: { planId: string; expectedRevision: number | null; decision: 'restore' }) {
    const plan = this.plans.get(input.planId)
    if (!plan || input.decision !== 'restore' || plan.expected !== input.expectedRevision)
      throw new ProfileError('REVISION_CONFLICT')
    const result = await this.write(plan.data, plan.expected, true)
    this.plans.delete(input.planId)
    return result
  }
  async recover(input: { expectedRevision: number }) {
    const old = await this.open()
    if (!old?.recovery) throw new ProfileError('RECOVERY_UNAVAILABLE')
    return this.write(old.recovery.data, input.expectedRevision, true)
  }
}

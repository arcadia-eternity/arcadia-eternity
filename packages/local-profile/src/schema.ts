import { z } from 'zod'
import { parseWithErrors, PetSetSchema, PetSchema } from '@arcadia-eternity/schema'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { MAX_STORED_TEAM_MEMBERS, migrateEmbeddedLibrary, newPersonalTeam } from './library'
import { nanoid } from 'nanoid'

export class ProfileError extends Error {
  constructor(
    readonly code: string,
    message = code,
    readonly path?: string,
  ) {
    super(message === 'PROFILE_BUSY' ? '个人资料暂时被占用，请稍后重试。' : message)
  }
}
export const MAX_BACKUP_BYTES = 24 * 1024 * 1024
const text = z.string().min(1).max(2048)
const identityText = '^(?!\\s)(?!.*\\s$)[^\\x00-\\x1f\\x7f-\\x9f]+$'
const instanceId = PetSchema.shape.id.unwrap()
// A stored pet needs an explicit ID and must reject extra fields, including inside its stat spreads.
const pet = z.strictObject({
  ...PetSchema.shape,
  id: instanceId,
  evs: PetSchema.shape.evs.strict(),
  ivs: PetSchema.shape.ivs.strict(),
  ivMax: PetSchema.shape.ivMax.unwrap().strict().optional(),
})
const hasUniqueItems = (items: readonly unknown[]) => new Set(items).size === items.length
export const IdentitySchema = z.strictObject({
  id: z.string().min(1).max(128).regex(new RegExp(identityText)),
  name: z.string().min(1).max(64).regex(new RegExp(identityText)),
})
export const SettingsSchema = z.strictObject({
  battleRenderer: z.enum(['swf', 'image']),
  battleMotion: z.enum(['standard', 'simple', 'reduced']),
  mute: z.boolean(),
  musicMute: z.boolean(),
  soundMute: z.boolean(),
  musicVolume: z.number().min(0).max(100),
  soundVolume: z.number().min(0).max(100),
  background: text,
  battleMusic: text,
  visibleLogTypes: z.array(z.enum(BattleMessageType)).refine(hasUniqueItems, 'Expected unique items'),
})
const LegacyDataSchema = z.strictObject({
  profile: IdentitySchema,
  library: z.strictObject({
    storage: z.array(pet).max(10000),
    teams: z
      .array(z.strictObject({ name: text, pets: z.array(pet).max(6), ruleSetId: text }))
      .min(1)
      .max(1000),
    currentTeamIndex: z.number().int().nonnegative(),
  }),
  settings: SettingsSchema,
})
const originSchema = z.strictObject({ name: z.string().min(1).max(256), version: text })
const revision = z.number().int().positive()
export const DataSchema = z.strictObject({
  profile: IdentitySchema,
  library: z.strictObject({
    version: z.literal(2),
    storage: z.array(pet.extend({ origin: originSchema.optional(), revision })).max(16000),
    teams: z
      .array(
        z.strictObject({
          id: instanceId,
          name: text,
          ruleSetId: text,
          revision,
          environmentPreference: z
            .strictObject({ source: text, environmentId: text, environmentVersion: text.optional() })
            .optional(),
          memberIds: z.array(instanceId).max(MAX_STORED_TEAM_MEMBERS).refine(hasUniqueItems, 'Expected unique items'),
        }),
      )
      .min(1)
      .max(1000),
    currentTeamIndex: z.number().int().nonnegative(),
  }),
  settings: SettingsSchema,
})
export type ProfileData = z.infer<typeof DataSchema>
export const BackupSchema = z.strictObject({
  format: z.literal('arcadia.profile'),
  version: z.literal(2),
  exportedAt: text,
  appVersion: text,
  data: DataSchema,
})
export type ProfileBackup = z.infer<typeof BackupSchema>

function parseProfile<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const path = issue.path.map(key => '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1')).join('')
  throw new ProfileError('INVALID_BACKUP', issue.message, path)
}

function bounds(value: unknown, depth = 0): void {
  if (depth > 32) throw new ProfileError('INVALID_BACKUP', '资料嵌套过深')
  if (typeof value === 'string' && value.length > 2048) throw new ProfileError('INVALID_BACKUP', '字段过长')
  if (value && typeof value === 'object') for (const v of Object.values(value)) bounds(v, depth + 1)
}
export function validateData(value: unknown): ProfileData {
  bounds(value)
  const data = parseProfile(DataSchema, value)
  checkReferences(data.library)
  if (new TextEncoder().encode(JSON.stringify(data)).byteLength > MAX_BACKUP_BYTES)
    throw new ProfileError('BACKUP_TOO_LARGE')
  return data
}
function checkReferences(library: ProfileData['library']) {
  if (library.currentTeamIndex >= library.teams.length)
    throw new ProfileError('INVALID_BACKUP', '队伍索引不存在', '/library/currentTeamIndex')
  const owned = new Set(library.storage.map(pet => pet.id))
  if (owned.size !== library.storage.length) throw new ProfileError('INVALID_BACKUP', '仓库精灵 ID 重复')
  if (new Set(library.teams.map(team => team.id)).size !== library.teams.length)
    throw new ProfileError('INVALID_BACKUP', '队伍 ID 重复')
  for (const team of library.teams)
    for (const id of team.memberIds)
      if (!owned.has(id)) throw new ProfileError('INVALID_BACKUP', `队伍 ${team.name} 引用了不存在的精灵 ${id}`)
}

export function validateLibrary(value: unknown): ProfileData['library'] {
  bounds(value)
  const library = parseProfile(DataSchema.shape.library, value)
  checkReferences(library)
  return library
}

/** Read portable team selections without resolving or acquiring their source environment. */
export function readSharedTeam(input: unknown, defaultName: string) {
  const envelope = Array.isArray(input) ? { pets: input } : input
  if (!envelope || typeof envelope !== 'object' || !('pets' in envelope) || !Array.isArray(envelope.pets))
    throw new ProfileError('INVALID_TEAM', '队伍文件缺少成员列表')
  if ('version' in envelope && envelope.version !== 2) throw new ProfileError('INVALID_TEAM', '队伍文件版本不受支持')
  const name = text.safeParse('name' in envelope ? envelope.name : defaultName)
  if (!name.success || envelope.pets.length > MAX_STORED_TEAM_MEMBERS)
    throw new ProfileError('INVALID_TEAM', '队伍名称或成员数量无效')
  const hints = envelope.pets.map((row: unknown) => {
    if (!row || typeof row !== 'object' || !('origin' in row)) return undefined
    const origin = originSchema.safeParse(row.origin)
    if (!origin.success) throw new ProfileError('INVALID_TEAM', '精灵来源信息无效')
    return origin.data
  })
  const pets = parseWithErrors(PetSetSchema, envelope.pets).map((item, index) =>
    hints[index] ? { ...item, origin: hints[index] } : item,
  )
  return { name: name.data, pets, ruleSetId: 'casual_standard_ruleset' }
}

export function migrateLegacyData(value: unknown): ProfileData {
  bounds(value)
  const data = parseProfile(LegacyDataSchema, value)
  for (const pets of [data.library.storage, ...data.library.teams.map(team => team.pets)]) {
    if (
      new Set(pets.map(pet => pet.id)).size !== pets.length ||
      pets.some(pet => Object.values(pet.ivs).some(iv => iv > 31))
    )
      throw new ProfileError('INVALID_BACKUP', '旧版精灵数据无效')
  }
  const library = migrateEmbeddedLibrary(data.library)
  for (const pet of library.storage) pet.ivMax = individualValueSpread(31)
  return validateData({ ...data, library })
}

export function parseBackup(input: string | Uint8Array): ProfileBackup {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  if (bytes.byteLength > MAX_BACKUP_BYTES) throw new ProfileError('BACKUP_TOO_LARGE')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new ProfileError('INVALID_BACKUP', '无法解析资料文件')
  }
  if (value && typeof value === 'object' && 'version' in value && value.version === 1 && 'data' in value)
    value = { ...value, version: 2, data: migrateLegacyData(value.data) }
  if (value && typeof value === 'object' && 'version' in value && value.version !== 2)
    throw new ProfileError('UNSUPPORTED_VERSION')
  bounds(value)
  const backup = parseProfile(BackupSchema, value)
  if (!Number.isFinite(Date.parse(backup.exportedAt))) throw new ProfileError('INVALID_BACKUP', '导出时间无效')
  return { ...backup, data: validateData(backup.data) }
}
export function defaultSettings(): ProfileData['settings'] {
  return {
    battleRenderer: 'swf',
    battleMotion: 'standard',
    mute: false,
    musicMute: false,
    soundMute: false,
    musicVolume: 50,
    soundVolume: 50,
    background: 'random',
    battleMusic: 'random',
    visibleLogTypes: [
      BattleMessageType.SkillUse,
      BattleMessageType.SkillUseFail,
      BattleMessageType.Damage,
      BattleMessageType.Heal,
      BattleMessageType.SkillMiss,
      BattleMessageType.PetSwitch,
      BattleMessageType.BattleStart,
      BattleMessageType.BattleEnd,
      BattleMessageType.ForcedSwitch,
      BattleMessageType.FaintSwitch,
      BattleMessageType.PetDefeated,
      BattleMessageType.MarkApply,
      BattleMessageType.MarkDestroy,
    ],
  }
}

export function defaultData(name?: string): ProfileData {
  const id = nanoid()
  return {
    profile: { id, name: name?.trim() || `游客-${id.slice(-4)}` },
    library: {
      storage: [],
      version: 2,
      teams: [newPersonalTeam('默认队伍', 'casual_standard_ruleset')],
      currentTeamIndex: 0,
    },
    settings: defaultSettings(),
  }
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}
// A non-JSON sentinel carries undecodable file bytes through the narrow string IPC contract.
export const RAW_BINARY_PREFIX = '\0arcadia-profile-bytes:'
export function rawProfileBytes(raw: string): Uint8Array {
  return raw.startsWith(RAW_BINARY_PREFIX)
    ? Uint8Array.from(atob(raw.slice(RAW_BINARY_PREFIX.length)), char => char.charCodeAt(0))
    : new TextEncoder().encode(raw)
}

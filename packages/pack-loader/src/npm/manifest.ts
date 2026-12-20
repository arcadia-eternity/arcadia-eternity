import { satisfies, validRange } from 'semver'
import release from '../../package.json' with { type: 'json' }
import { effectSdkApiVersion } from '@arcadia-eternity/const'
import { cloneJson, createDraft, fail, type Json } from '../works/model'
import type { NpmContentManifest } from './inspect'

export function validatePackagePath(file: string) {
  if (
    typeof file !== 'string' ||
    !file ||
    file.includes('\\') ||
    file.includes('\0') ||
    file.startsWith('/') ||
    /^[A-Za-z]:/.test(file) ||
    file.split('/').some(part => !part || part === '.' || part === '..' || part === 'node_modules')
  )
    fail('NPM_PATH', file, 'Expected a package-relative file outside node_modules')
}
export function readManifest(value: unknown): NpmContentManifest {
  const input = cloneJson(value) as NpmContentManifest
  if (
    !input ||
    input.formatVersion !== 1 ||
    Object.keys(input).some(
      key =>
        ![
          'formatVersion',
          'projectId',
          'namespace',
          'content',
          'effects',
          'effectSources',
          'effectArtifact',
          'sdkApi',
          'assets',
          'presentation',
        ].includes(key),
    )
  )
    fail('NPM_METADATA', 'arcadia', 'Unsupported Arcadia package metadata')
  createDraft(input.projectId, input.projectId, input.namespace)
  validatePackagePath(input.content)
  if (input.effectSources !== undefined) {
    validatePackagePath(input.effectSources)
    if (input.effects !== undefined || input.effectArtifact === undefined)
      fail('NPM_MANIFEST', 'effectSources', 'Source discovery requires an artifact and no manual effects entry')
  }
  if (input.effects !== undefined) validatePackagePath(input.effects)
  if (input.effectArtifact !== undefined) validatePackagePath(input.effectArtifact)
  if (input.presentation !== undefined) validatePackagePath(input.presentation)
  if (
    (input.effects !== undefined || input.effectArtifact !== undefined || input.sdkApi !== undefined) &&
    input.sdkApi !== effectSdkApiVersion
  )
    fail('SDK_INCOMPATIBLE', 'arcadia.sdkApi', `Code packages require Effect SDK API ${effectSdkApiVersion}`)
  input.assets ??= {}
  if (!input.assets || typeof input.assets !== 'object' || Array.isArray(input.assets))
    fail('NPM_METADATA', 'arcadia.assets', 'Invalid asset files')
  for (const [hash, path] of Object.entries(input.assets)) {
    if (!/^[a-f0-9]{64}$/.test(hash)) fail('NPM_METADATA', 'arcadia.assets', 'Invalid asset hash')
    validatePackagePath(path)
  }
  return input
}

/** Content compatibility is independent of the loader release and installed base pack. */
export function checkArcadiaVersion(name: string, engines: Json | undefined) {
  if (!engines || typeof engines !== 'object' || Array.isArray(engines) || !Object.hasOwn(engines, 'arcadia')) return
  const range = engines.arcadia
  if (typeof range !== 'string' || !range.trim() || range.length > 256 || !validRange(range))
    throw Object.assign(new Error(`${name} 的 engines.arcadia 必须是有效的版本范围。`), {
      code: 'ARCADIA_VERSION_RANGE_INVALID',
    })
  if (!satisfies(release.arcadiaEngineVersion, range))
    throw Object.assign(new Error(`${name} 要求 Arcadia ${range}，当前引擎版本为 ${release.arcadiaEngineVersion}。`), {
      code: 'ARCADIA_VERSION_INCOMPATIBLE',
    })
}

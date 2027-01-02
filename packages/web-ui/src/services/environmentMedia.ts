import pLimit from 'p-limit'
import { archiveUrl, distribution, mediaRoute } from './mediaDistribution'
import { ResourceUnavailableError } from './resourceTransport'
import { equippedSkin, showSkins, skinsForCatalog } from './skins'
import { resolvePackageMedia } from './mediaRegistry'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { contentLanguage, environmentLocaleText } from '@/i18n/serverContent'
import {
  battleMediaKinds,
  presentationResources,
  skinPresentations,
  mediaKindForResource,
  type MediaKind,
  type ContentPresentation,
} from '@arcadia-eternity/schema'
import {
  battleUiUrl,
  mediaEnvironment,
  mediaDigest,
  canPersistMedia,
  warmLocalMedia,
  warmMedia,
  ensureMediaCached,
  type MediaCatalog,
  type MediaEnvironment,
} from './mediaLoader'
import { startMediaPreload } from './mediaPreloadProgress'
import { withPreloadBackoff } from './mediaPreloadRetry'
import { beginMediaPriority, waitForMediaPriority, type MediaPriority } from './mediaPriority'
import { waitForSharedMedia } from './sharedRead'

type Asset = { url: string; archive?: string; kind?: MediaKind; limit?: number; label?: string }
export type MediaPet = {
  species: string
  deferSprite?: boolean
  originalSpecies?: string
  skinId?: string
  elements?: readonly string[]
  skills?: readonly string[]
  ability?: string
  emblem?: string
  marks?: readonly string[]
}
function presentationAssets(row: { id: string; name?: string; presentation?: ContentPresentation }): Asset[] {
  const p = row.presentation
  if (!p) return []
  return presentationResources(p).flatMap(({ reference, kind }) =>
    typeof reference === 'string' ? [{ url: officialAssetUrl(reference), kind, label: row.name || row.id }] : [],
  )
}

export function allEnvironmentAssets(content: MediaCatalog, environment: MediaEnvironment): Asset[] {
  const declared = environment.resources.map(row => {
    return { url: officialAssetUrl(row.source), label: row.id, kind: mediaKindForResource(row) }
  })
  const presentations = [content.species, content.skills, content.marks].flatMap(rows =>
    rows.flatMap(row => presentationAssets(row)),
  )
  const species = new Set<string>(content.species.map(row => row.id))
  const skins = skinsForCatalog(content).flatMap(pack =>
    pack.skins.flatMap(skin =>
      species.has(skin.species)
        ? skinPresentations(skin).flatMap(presentation =>
            presentationAssets({ id: skin.key, name: skin.name, presentation }),
          )
        : [],
    ),
  )
  return [...presentations, ...declared, ...skins]
}

function mediaOrigin(url: string, environment: MediaEnvironment) {
  const source = resolvePackageMedia(url, environment).url
  if (/^https?:\/\//i.test(source)) {
    try {
      return new URL(source).origin
    } catch {
      // Invalid URLs cannot be grouped by origin. Let the loader report the failure.
    }
  }
}

function assetRoute(url: string, environment: MediaEnvironment) {
  const source = resolvePackageMedia(url, environment)
  return mediaRoute(source.url, mediaDigest(source.environment, source.url))
}

export async function preloadMedia(
  assets: Asset[],
  environment: MediaEnvironment,
  signal: AbortSignal,
  {
    save,
    verifySaved = false,
    label = save ? '缓存环境资源' : '对战资源',
    background = false,
    teamUrls,
    retry = false,
    waitForIdle,
    priority = save || background ? 'background' : 'critical',
  }: {
    save?: (completed: number, total: number, failed: number) => void
    verifySaved?: boolean
    label?: string
    background?: boolean
    teamUrls?: ReadonlySet<string>
    retry?: boolean
    waitForIdle?: () => Promise<void>
    priority?: MediaPriority
  } = {},
) {
  const unique = new Map<string, Asset>()
  const typeConflicts = new Set<string>()
  for (const item of assets) {
    const source = resolvePackageMedia(item.url, environment)
    if (!item.archive && mediaRoute(source.url, mediaDigest(source.environment, source.url)) === 'excluded') continue
    if (save && !canPersistMedia(source.environment, source.url)) continue
    // A skin may reference a default asset through its own scoped URL.
    const pin = source.environment.hashes.get(source.url)
    const key = pin ? JSON.stringify([source.url, pin]) : item.url
    const previous = unique.get(key)
    if (!previous) unique.set(key, { ...item })
    else {
      if (previous.kind && item.kind && previous.kind !== item.kind) typeConflicts.add(previous.url)
      previous.kind ??= item.kind
      if (item.limit !== undefined) previous.limit = Math.min(previous.limit ?? item.limit, item.limit)
    }
  }
  const items = [...unique.values()]
  save?.(0, items.length, 0)
  if (!items.length || signal.aborted) return 0
  const batch = startMediaPreload(label, items.length, signal, save)
  const initial = background ? (distribution.workers ?? (items.length > 32 ? 1 : 3)) : priority === 'deferred' ? 2 : 3
  const adaptive =
    priority === 'background' && (background || save) && !distribution.workers && !items.some(item => item.archive)
  const workers = adaptive ? (save ? 16 : 8) : initial
  const pool = adaptive ? pLimit(initial) : undefined
  let successes = 0
  let generation = 0
  let pending = items.map((_, index) => index)
  // Storage is shared across origins. Only an explicit retry should probe a full backend again.
  const blocked = new Set<number>()
  const storageBudget: { full?: DOMException } = {}
  let retryDelay = 15_000
  let unavailable = false
  async function runPass() {
    unavailable = false
    const pausedOrigins = retry ? new Set<string>() : undefined
    const failures = new Map<string, number>()
    const skipped: number[] = []
    const endPriority = beginMediaPriority(priority)
    signal.addEventListener('abort', endPriority, { once: true })
    const waiting = background ? new Map(pending.map(index => [items[index]!.url, index])) : undefined
    const promoted = new Set<Promise<void>>()
    let next = 0
    async function processItem(index: number, urgent = false, requested?: MediaPriority) {
      const { url, kind, limit, label, archive } = items[index]!
      await batch.run(index, label ?? `资源 ${index + 1}`, () => {
        if (typeConflicts.has(url)) throw new Error('同一资源地址声明了不同的媒体类型')
        // Only the owner of an actual download contributes feedback, never a cache hit or a shared reader.
        let started: number | undefined
        const options = {
          environment,
          signal,
          kind,
          maxBytes: limit,
          background,
          requireSave: !!save,
          verifySaved,
          storageBudget: background ? storageBudget : undefined,
          priority: urgent ? requested : priority,
          onDownload:
            pool && !urgent
              ? () => {
                  started = generation
                }
              : undefined,
        }
        const sweep = !!save || (background && !urgent)
        const host = sweep && pausedOrigins && mediaOrigin(url, environment)
        const load = !sweep
          ? warmMedia(url, options)
          : archive
            ? waitForSharedMedia(
                import('./mediaArchives').then(({ preloadArchive }) => preloadArchive(archive)),
                signal,
              )
            : ensureMediaCached(url, options, teamUrls?.has(url))
        return load.then(
          result => {
            if (host && result !== 'cached') failures.delete(host)
            // Add one slot per successful window, up to the batch's ceiling.
            if (pool && started === generation && pool.concurrency < workers && ++successes >= pool.concurrency) {
              successes = 0
              pool.concurrency++
            }
            return result
          },
          error => {
            if (storageBudget.full && error === storageBudget.full) blocked.add(index)
            if (pool && started === generation && !signal.aborted && error instanceof ResourceUnavailableError) {
              // Several requests from the same window may fail together. Cut just once.
              generation++
              successes = 0
              pool.concurrency = Math.max(1, Math.floor(pool.concurrency / 2))
            }
            // Only transport outages should suppress unrelated files on the same host.
            if (host && error instanceof ResourceUnavailableError) {
              unavailable = true
              const count = (failures.get(host) ?? 0) + 1
              failures.set(host, count)
              if (count >= 6) pausedOrigins?.add(host)
            } else if (host) failures.delete(host)
            throw error
          },
        )
      })
    }
    // The promoted read starts the shared flight, so it carries the requesting consumer's priority.
    function promote(url: string, requested?: MediaPriority) {
      const index = waiting?.get(url)
      if (index === undefined || signal.aborted) return
      waiting!.delete(url)
      const task = processItem(index, true, requested)
      promoted.add(task)
      void task.then(
        () => promoted.delete(task),
        () => promoted.delete(task),
      )
    }
    async function takeNext() {
      if (signal.aborted || next >= pending.length) return
      // Check priority and idle time after admission. Promoted items do not wait.
      await waitForMediaPriority(priority, signal)
      if (waitForIdle) await waitForIdle()
      if (signal.aborted || next >= pending.length) return
      const index = pending[next++]!
      const url = items[index]!.url
      if (waiting && !waiting.delete(url)) return
      if (pausedOrigins?.size && pausedOrigins.has(mediaOrigin(url, environment) ?? '')) {
        if (!batch.hasFailed(index)) skipped.push(index)
      } else await processItem(index)
    }
    async function worker() {
      // Queue at most one job per worker, even for catalogs with thousands of entries.
      while (!signal.aborted && next < pending.length) {
        if (pool) await pool(takeNext)
        else await takeNext()
      }
    }
    if (waiting) environment.promote = promote
    try {
      await Promise.all(Array.from({ length: Math.min(pending.length, workers) }, worker))
      await Promise.all(promoted)
    } finally {
      if (waiting && environment.promote === promote) delete environment.promote
      signal.removeEventListener('abort', endPriority)
      endPriority()
    }
    // Give untouched files priority over repeated failures on the same origin.
    pending = [...skipped, ...pending.filter(index => !blocked.has(index) && batch.hasFailed(index))]
    return pending.length
  }
  async function run(automatic = false): Promise<number> {
    if (!automatic) {
      pending.push(...blocked)
      blocked.clear()
      delete storageBudget.full
    }
    try {
      const failed = retry && !automatic ? await withPreloadBackoff(signal, runPass) : await runPass()
      return failed + blocked.size
    } finally {
      batch.finish()
      if (background && retry && (pending.length || blocked.size)) {
        batch.allowRetry(run, distribution.autoRetry && unavailable ? retryDelay : undefined)
        retryDelay = Math.min(retryDelay * 2, 300_000)
      }
    }
  }
  return run()
}

let sceneChoices = { music: Math.random(), background: Math.random() }
export function resetBattleScene() {
  sceneChoices = { music: Math.random(), background: Math.random() }
}
export function battleScene(environment: MediaEnvironment, tag: 'music' | 'background', choice: string) {
  const rows = environment.resources.filter(row => row.tags?.includes(tag))
  const row = rows.find(row => row.id === choice) ?? rows[Math.floor(sceneChoices[tag] * rows.length)]
  return row && officialAssetUrl(row.source)
}

type PreloadSettings = { battleRenderer: string; battleMusic: string | null; background: string }
type TeamMedia = {
  /** Assets the battle page waits for. */
  critical: Asset[]
  /** Music, pet SWF animations, cries and skill sounds. Sprites show their static image until the movie is ready. */
  deferred: Asset[]
  optional: Asset[]
}
function teamMediaAssets(
  content: MediaCatalog,
  env: MediaEnvironment,
  pets: readonly MediaPet[],
  settings: PreloadSettings,
  globalMarks: readonly string[] = [],
): TeamMedia {
  const critical: Asset[] = []
  const movies: Asset[] = []
  const sounds: Asset[] = []
  const optional: Asset[] = []
  const animated = settings.battleRenderer !== 'image'
  const add = (list: Asset[], url: unknown, kind: MediaKind, label: string) => {
    if (typeof url === 'string' && url) list.push({ url: officialAssetUrl(url), kind, label })
  }
  const background = battleScene(env, 'background', settings.background)
  if (background) critical.push({ url: background, kind: 'image', label: '战斗背景' })
  const music = settings.battleMusic === null ? undefined : battleScene(env, 'music', settings.battleMusic)
  if (music) movies.push({ url: music, kind: 'audio', label: '战斗音乐' })
  const elements = [...new Set(pets.filter(pet => !pet.deferSprite).flatMap(pet => pet.elements ?? []))].flatMap(
    element => {
      const url = battleUiUrl('element:' + element, true, env)
      return url ? [{ url, kind: 'image' as const, label: element }] : []
    },
  )
  critical.push(...elements)
  const bySpecies = new Map(content.species.map(row => [row.id as string, row]))
  for (const pet of pets) {
    const row = bySpecies.get(pet.species)
    const skin = equippedSkin(pet.originalSpecies ?? pet.species, pet.skinId)
    const variants = skin ? skinPresentations(skin) : []
    const defaults = skin
      ? [skin.species, ...Object.keys(skin.forms ?? {})]
          .filter(id => id !== pet.species)
          .map(id => bySpecies.get(id)?.presentation)
      : []
    for (const presentation of [row?.presentation, ...variants, ...defaults]) {
      if (!presentation) continue
      const primary = presentation === row?.presentation
      const name = primary ? row?.name || pet.species : skin?.name || pet.species
      const images = primary && !pet.deferSprite ? critical : movies
      add(images, presentation.icon, 'image', name + ' · 图标')
      add(sounds, presentation.cry, 'audio', name + ' · 叫声')
      if (!primary) add(images, presentation.portrait, 'image', name + ' · 立绘')
      const model = presentation.battle
      if (model?.renderer === 'image') add(images, model.source, 'image', name + ' · 战斗图像')
      else {
        add(images, model?.fallback ?? presentation.portrait, 'image', name + ' · 备用图像')
        if (animated && model) {
          add(movies, model.source, battleMediaKinds[model.renderer], name + ' · 动画')
          add(movies, model.materials, 'unity', name + ' · 材质')
        }
      }
      for (const id of primary ? (pet.skills ?? []) : Object.keys(presentation.skills ?? {})) {
        const slot = presentation.skills?.[id]
        add(sounds, slot?.sfx, 'audio', name + ' · 音效')
        if (animated) add(optional, slot?.vfx, 'swf', name + ' · 特效')
      }
    }
  }
  const skills = new Set(pets.flatMap(p => p.skills ?? []))
  const referencedMarks = new Set<string>()
  for (const row of content.skills) {
    if (!skills.has(row.id)) continue
    const description =
      environmentLocaleText('skill', row.id, 'description', contentLanguage.value, content) ?? row.description
    if (description) {
      const references = new Set<string>()
      for (const match of description.matchAll(/<mark>([^<>]+)<\/mark>/g)) {
        references.add(match[1]!.trim())
        if (references.size === 3) break
      }
      for (const id of references) referencedMarks.add(id)
    }
    if (!row.presentation) continue
    const name = row.name || row.id
    add(sounds, row.presentation.sfx, 'audio', `${name} · 音效`)
    if (animated) add(optional, row.presentation.vfx, 'swf', `${name} · 特效`)
  }
  const marks = new Set([...globalMarks, ...pets.flatMap(p => [p.ability, p.emblem, ...(p.marks ?? [])])])
  for (const row of content.marks) {
    if (!marks.has(row.id) && !referencedMarks.has(row.id)) continue
    add(marks.has(row.id) ? critical : optional, row.presentation?.icon, 'image', `${row.name || row.id} · 图标`)
  }
  return { critical, deferred: [...movies, ...sounds], optional }
}

export async function warmLocalTeam(
  content: MediaCatalog,
  pets: readonly MediaPet[],
  settings: PreloadSettings,
  signal: AbortSignal,
  nextIdle: () => Promise<void>,
) {
  const environment = mediaEnvironment(content)
  const { critical, deferred, optional } = teamMediaAssets(content, environment, pets, settings)
  const seen = new Set<string>()
  for (const { url, kind } of [...critical, ...deferred, ...optional]) {
    if (seen.has(url) || assetRoute(url, environment) !== 'remote-preload') continue
    if (seen.size) await nextIdle()
    if (signal.aborted) break
    seen.add(url)
    await warmLocalMedia(url, { environment, kind, signal, priority: 'background' })
  }
}

export function createMediaPreloader(
  label: string,
  scope: 'team' | 'environment' | 'preview' = 'team',
  waitForIdle?: () => Promise<void>,
) {
  let current:
    { environment: MediaEnvironment; key: string; controller: AbortController; done: Promise<number> } | undefined
  function stop() {
    current?.controller.abort()
    current = undefined
  }
  return {
    stop,
    get ready() {
      return current?.done
    },
    update(
      content: MediaCatalog | null,
      pets: readonly MediaPet[],
      settings: PreloadSettings,
      globalMarks: readonly string[] = [],
    ) {
      if (!content) {
        stop()
        return false
      }
      const environment = mediaEnvironment(content)
      const full = scope === 'environment'
      const key = full
        ? JSON.stringify(skinsForCatalog(content).map(pack => pack.scope))
        : JSON.stringify([
            pets,
            showSkins.value,
            pets.map(pet => equippedSkin(pet.originalSpecies ?? pet.species, pet.skinId)?.version),
            globalMarks,
            contentLanguage.value,
            settings.battleRenderer,
            settings.background,
            settings.battleMusic,
          ])
      if (current?.environment === environment && current.key === key) return false

      const { critical, deferred, optional } = teamMediaAssets(content, environment, pets, settings, globalMarks)
      const previous = current
      const controller = new AbortController()
      const { signal } = controller
      let done: Promise<number>
      if (full) {
        const team = [...critical, ...deferred, ...optional]
        const chunks = (distribution.preloadArchives ?? []).map((archive, index) => ({
          archive,
          url: archiveUrl(archive + '.bin'),
          label: `资源包 ${index + 1}`,
        }))
        const remote = [...team, ...allEnvironmentAssets(content, environment)].filter(
          item => assetRoute(item.url, environment) === 'remote-preload',
        )
        const options = {
          background: true,
          retry: true,
          teamUrls: new Set(team.map(asset => asset.url)),
          waitForIdle,
        }
        // A background pass owns the environment's promotion queue. Finish local reads first.
        if (chunks.length && remote.every(item => item.kind === 'swf')) {
          done = preloadMedia(chunks, environment, signal, { ...options, label: '离线资源包' })
          if (remote.length) {
            done = done.then(async failed => {
              if (signal.aborted) return failed
              const movies = await preloadMedia(remote, environment, signal, { ...options, label: 'SWF 动画预载' })
              return failed + movies
            })
          }
        } else {
          done = preloadMedia([...chunks, ...remote], environment, signal, { ...options, label })
        }
      } else if (scope === 'preview') {
        const visuals = [...critical, ...deferred.filter(asset => asset.kind !== 'audio')].filter(asset => {
          const route = assetRoute(asset.url, environment)
          return route === 'remote-preload' || route === 'bundled-preload'
        })
        done = preloadMedia(visuals, environment, signal, { label, priority: 'deferred' })
      } else {
        // `ready` covers only what the battle page waits for. Deferred reads yield to it between items.
        done = preloadMedia(critical, environment, signal, { label })
        const later = deferred.length
          ? preloadMedia(deferred, environment, signal, { label: `${label} · 动画与音效`, priority: 'deferred' })
          : Promise.resolve(0)
        void later
          .then(() => {
            if (optional.length && !signal.aborted)
              return preloadMedia(optional, environment, signal, {
                label: `${label} · 特效与图标`,
                priority: 'deferred',
              })
          })
          .catch(error => {
            if (!signal.aborted) console.warn('对战媒体预载失败', error)
          })
      }
      void done.catch(error => {
        if (!signal.aborted) console.warn('资源预载失败', error)
      })
      current = { environment, key, controller, done }
      // Join shared reads before releasing the previous selection's subscriptions.
      previous?.controller.abort()
      return true
    },
  }
}

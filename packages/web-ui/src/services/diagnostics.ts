import { onScopeDispose, type App } from 'vue'
import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import type { MediaKind } from '@arcadia-eternity/schema'
import { version } from '../../package.json'
import { isDesktop, isStaticMode } from '@/utils/env'

// Only pass scalar diagnostics here. Never retain stores, messages, selections or errors.
type Fields = Record<string, string | number | boolean | null | undefined>
type Section = 'client' | 'expedition' | 'battle'
const sections = new Map<Section, () => Fields>()
const events: Fields[] = []
const errors: Fields[] = []
const mediaFailures = new Map<MediaKind, number>()

// A missing archive can cause many simultaneous misses. Keep the event history usable.
export function traceMediaFailure(kind: MediaKind, cause: unknown) {
  const count = mediaFailures.get(kind) ?? 0
  mediaFailures.set(kind, count + 1)
  if (!count) traceError('media-' + kind, cause)
}

export function useDiagnosticSection(name: Section, read: () => Fields) {
  sections.set(name, read)
  onScopeDispose(() => {
    if (sections.get(name) === read) sections.delete(name)
  })
}

export function traceEvent(event: string, fields: Fields = {}) {
  events.push({ at: new Date().toISOString(), event, ...fields })
  if (events.length > 48) events.shift()
}

const knownErrors = new Map([
  ['Wrong save owner', 'wrong-owner'],
  ['Expedition storage is busy', 'storage-busy'],
  ['Expedition write aborted', 'write-aborted'],
  ['Invalid expedition slots', 'invalid-slots'],
  ['Invalid run', 'invalid-run'],
  ['Orphan battle snapshot', 'orphan-snapshot'],
  ['当前服务器不支持云存档', 'cloud-unsupported'],
  ['远征存档过大', 'save-too-large'],
  ['云存档暂不可用', 'cloud-unavailable'],
  ['未收到存档确认', 'cloud-unconfirmed'],
  ['登录账号已变化', 'account-changed'],
  ['同步请求过于频繁，请稍后再试', 'rate-limit'],
  ['Stale expedition save', 'stale-save'],
  ['Content revision mismatch', 'revision-mismatch'],
  ['标准远征内容与客户端发行版本不匹配', 'release-mismatch'],
  ['请更新客户端以匹配远征基础包', 'base-mismatch'],
  ['当前自定义环境缺少标准远征所需的内容包', 'missing-pack'],
  ['远征需要已安装的对战环境', 'missing-environment'],
  ['请先恢复本机档案', 'profile-blocked'],
  ['Failed to fetch', 'fetch-failed'],
  ['Load failed', 'fetch-failed'],
])

// Error text and stacks may include account IDs, paths, response bodies and signed URLs.
export function traceError(source: string, cause: unknown) {
  try {
    const error = cause instanceof Error || cause instanceof DOMException ? cause : undefined
    const message = error?.message ?? (typeof cause === 'string' ? cause : '')
    const name = typeof error?.name === 'string' ? error.name : ''
    const kind =
      /^(Type|Syntax|Range|Reference|Network|QuotaExceeded|Security|Timeout|Abort|DataClone|InvalidState)Error$/.test(
        name,
      )
        ? name
        : 'Error'
    const code = knownErrors.get(message) ?? (/timeout|timed out|超时/i.test(message) ? 'timeout' : undefined)
    const frames = error?.stack
      ?.slice(0, 4096)
      .split('\n')
      .slice(1)
      .map(line =>
        line.match(
          /(?:\/assets\/|\/src\/(?:[\w-]+\/)*)([\w-]{1,90}\.(?:js|ts|vue))(?:\?[^\s:]*)?:(\d{1,8}):(\d{1,8})\)?$/,
        ),
      )
      .filter(match => !!match)
      .slice(0, 4)
      .map(match => match.slice(1).join(':'))
      .join(' ')
    errors.push({ at: new Date().toISOString(), source, kind, code, frames: frames || undefined })
    if (errors.length > 12) errors.shift()
  } catch {
    // Rejected promises can contain arbitrary values, including throwing getters.
  }
}

export function installDiagnostics(app: App) {
  const failed = (event: ErrorEvent) => traceError('window', event.error)
  const rejected = (event: PromiseRejectionEvent) => traceError('promise', event.reason)
  window.addEventListener('error', failed)
  window.addEventListener('unhandledrejection', rejected)
  app.onUnmount(() => {
    window.removeEventListener('error', failed)
    window.removeEventListener('unhandledrejection', rejected)
    events.length = errors.length = 0
    mediaFailures.clear()
  })
}

export function revision(value?: string) {
  return value && /^[a-f0-9]{64}$/i.test(value) ? value : undefined
}

export function diagnosticReport(settings: Fields) {
  const ua = navigator.userAgent
  const runtime: Fields = {
    version,
    protocol: PROTOCOL_VERSION,
    commit: /^[0-9a-f]{7,40}$/i.test(import.meta.env.VITE_COMMIT_HASH ?? '')
      ? import.meta.env.VITE_COMMIT_HASH
      : undefined,
    platform:
      import.meta.env.MODE === 'expedition-toy' ? 'Toy' : isDesktop ? 'Electron' : isStaticMode ? 'Static' : 'Web',
    browser: ua.match(/(?:Edg|Electron|FxiOS|CriOS)\/\d+/)?.[0] ?? ua.match(/(?:Firefox|Chrome|Version)\/\d+/)?.[0],
    os: ua.match(/Android|iPhone|iPad|Windows|Mac OS X|Linux/)?.[0],
    viewport: [window.innerWidth, window.innerHeight].join('x'),
    dpr: window.devicePixelRatio,
    online: navigator.onLine,
    fullscreen: !!document.fullscreenElement,
    ...settings,
  }
  return {
    format: 'arcadia.diagnostics',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    runtime,
    mediaFailures: Object.fromEntries(mediaFailures),
    client: sections.get('client')?.(),
    expedition: sections.get('expedition')?.(),
    battle: sections.get('battle')?.(),
    events: events.slice(),
    errors: errors.slice(),
  }
}

export function diagnosticSummary(report: ReturnType<typeof diagnosticReport>) {
  const { createdAt, runtime, client, expedition, battle, events, errors } = report
  const line = (...values: Fields[string][]) => values.filter(v => v != null && v !== '').join(' · ')
  const lines = [
    line('灯泡 v' + runtime.version, runtime.platform, runtime.commit, '协议 ' + runtime.protocol),
    line(createdAt, runtime.os, runtime.browser, runtime.viewport),
    line(runtime.renderer, runtime.motion, runtime.online ? '网络在线' : '网络离线', runtime.fullscreen ? '全屏' : ''),
  ]
  if (runtime.environment) lines.push('环境 ' + String(runtime.environment).slice(0, 12))
  for (const [kind, count] of Object.entries(report.mediaFailures)) lines.push(line('资源加载失败', kind, count))
  if (client) lines.push(line(client.page, client.connection, client.matchmaking, client.profile))
  if (expedition)
    lines.push(
      line(
        '远征',
        expedition.view,
        expedition.loading,
        expedition.phase,
        expedition.wins != null ? expedition.wins + ' 胜' : '',
        expedition.sequence != null ? '存档序号 ' + expedition.sequence : '',
        expedition.sync,
        expedition.error ? '异常' : '',
      ),
    )
  if (battle)
    lines.push(
      line(
        '对战',
        battle.source,
        '回合 ' + battle.turn,
        battle.phase,
        '序号 ' + battle.sequence,
        battle.waiting ? '等待响应' : '',
        battle.reconnecting ? '重连中' : '',
        battle.error ? '异常' : '',
      ),
    )
  for (const event of events.slice(-4)) {
    lines.push(
      line(
        String(event.at).slice(11, 23),
        event.event,
        event.page,
        event.status,
        event.stage,
        event.action,
        event.side,
        event.reason,
        event.sequence,
      ),
    )
  }
  for (const error of errors.slice(-3)) {
    lines.push(
      line(
        String(error.at).slice(11, 23),
        error.source,
        error.kind,
        error.code,
        String(error.frames ?? '').split(' ')[0],
      ),
    )
  }
  return lines.join('\n')
}

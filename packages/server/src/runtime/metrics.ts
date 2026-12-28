import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { Agent as HttpAgent } from 'node:http'
import { Agent as HttpsAgent } from 'node:https'

export interface GrafanaCloudMetricsOptions {
  endpoint: string
  instanceId: string
  apiToken: string
  serviceName?: string
}

export interface RuntimeMetricState {
  rooms: number
  onlinePlayers: number
  sessions: { used: number; limit: number; rejections: number; evictions: number }
  activeBattles: number
  queuedBattles: number
  matchmakingPlayers: number
}

export interface RuntimeMetrics {
  observeMatchmaking(phase: 'waiting' | 'launch', seconds: number): void
  observeHttpRequest(method: string, route: string, statusCode: number, durationSeconds: number): void
  shutdown(): Promise<void>
}

export function createRuntimeMetrics(
  options: GrafanaCloudMetricsOptions,
  readState: () => RuntimeMetricState,
): RuntimeMetrics {
  const Agent = new URL(options.endpoint).protocol === 'https:' ? HttpsAgent : HttpAgent
  const agent = new Agent({ keepAlive: true, proxyEnv: process.env })
  const exporter = new OTLPMetricExporter({
    url: options.endpoint,
    httpAgentOptions: () => agent,
    timeoutMillis: 2_000,
    headers: {
      Authorization: `Basic ${Buffer.from(`${options.instanceId}:${options.apiToken}`).toString('base64')}`,
    },
  })
  const meterProvider = new MeterProvider({
    resource: resourceFromAttributes({
      'service.name': options.serviceName ?? 'arcadia-eternity-server',
    }),
    readers: [
      new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 30_000, exportTimeoutMillis: 2_500 }),
    ],
  })
  const meter = meterProvider.getMeter('arcadia-eternity-server')
  const requests = meter.createCounter('arcadia_http_server_requests_total', {
    description: 'Completed HTTP requests',
  })
  const duration = meter.createHistogram('arcadia_http_server_request_duration_seconds', {
    description: 'HTTP request duration in seconds',
    unit: 's',
  })
  const matchmaking = meter.createHistogram('arcadia_matchmaking_duration_seconds', {
    description: 'Time waiting for a match per player or launching a match per pair',
    unit: 's',
  })
  meter
    .createObservableGauge('arcadia_rooms', { description: 'Current number of rooms' })
    .addCallback(observable => observable.observe(readState().rooms))
  meter
    .createObservableGauge('arcadia_online_players', { description: 'Current number of connected players' })
    .addCallback(observable => observable.observe(readState().onlinePlayers))
  meter
    .createObservableGauge('arcadia_session_capacity_usage', { description: 'Fraction of in-memory sessions in use' })
    .addCallback(observable => {
      const { used, limit } = readState().sessions
      observable.observe(used / limit)
    })
  meter
    .createObservableGauge('arcadia_disconnected_sessions', { description: 'Resident sessions without sockets' })
    .addCallback(observable => {
      const { sessions, onlinePlayers } = readState()
      observable.observe(Math.max(0, sessions.used - onlinePlayers))
    })
  meter
    .createObservableCounter('arcadia_session_capacity_rejections_total', {
      description: 'Session capacity rejections',
    })
    .addCallback(observable => observable.observe(readState().sessions.rejections))
  meter
    .createObservableCounter('arcadia_session_evictions_total', { description: 'Idle SQL-backed sessions released' })
    .addCallback(observable => observable.observe(readState().sessions.evictions))
  meter
    .createObservableGauge('arcadia_active_battles', { description: 'Current number of active battles' })
    .addCallback(observable => observable.observe(readState().activeBattles))
  meter
    .createObservableGauge('arcadia_queued_battles', { description: 'Battles waiting for a worker' })
    .addCallback(observable => observable.observe(readState().queuedBattles))
  meter
    .createObservableGauge('arcadia_matchmaking_players', { description: 'Prepared players waiting for a match' })
    .addCallback(observable => observable.observe(readState().matchmakingPlayers))
  meter
    .createObservableGauge('arcadia_process_resident_memory_bytes', {
      description: 'Node.js process resident memory in bytes',
      unit: 'By',
    })
    .addCallback(observable => observable.observe(process.memoryUsage().rss))
  meter
    .createObservableGauge('arcadia_process_heap_used_bytes', {
      description: 'Node.js heap memory in use in bytes',
      unit: 'By',
    })
    .addCallback(observable => observable.observe(process.memoryUsage().heapUsed))
  meter
    .createObservableGauge('arcadia_process_uptime_seconds', {
      description: 'Node.js process uptime in seconds',
      unit: 's',
    })
    .addCallback(observable => observable.observe(process.uptime()))

  return {
    observeMatchmaking(phase, seconds) {
      matchmaking.record(seconds, { phase })
    },
    observeHttpRequest(method, route, statusCode, durationSeconds) {
      const attributes = {
        'http.request.method': method,
        'http.route': route,
        'http.response.status_code': statusCode,
      }
      requests.add(1, attributes)
      duration.record(durationSeconds, attributes)
    },
    async shutdown() {
      try {
        await meterProvider.shutdown({ timeoutMillis: 5_000 })
      } catch (error) {
        console.warn('Server shutdown could not flush metrics', error)
      } finally {
        agent.destroy()
      }
    },
  }
}

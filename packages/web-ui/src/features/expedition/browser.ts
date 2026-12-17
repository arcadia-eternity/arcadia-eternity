import type { ExpeditionCatalog } from '@arcadia-eternity/expedition'
import type { ExpeditionHost } from '@arcadia-eternity/expedition-ui/host'
import { sha256Hex } from '@arcadia-eternity/const'
import { createSwfPlayer } from '../../services/swf/adapter'
import { readSwfContainer } from '../../services/swf/assets'
import { readResourceBytes } from '../../services/resourceTransport'

// Leaf services only. Both the standalone entry and the local route use this browser adapter.
export function createBrowserHost({ battleSandbox = true, swfSandbox = true } = {}): ExpeditionHost {
  const playback =
    swfSandbox === false ? { sandbox: false as const, movieHashes: new Set(__EXPEDITION_MOVIE_HASHES__) } : {}
  return {
    async prepare(signal) {
      const read = async <T>(file: string): Promise<T> => {
        const response = await fetch(import.meta.env.BASE_URL + 'expedition/' + file + '.json', { signal })
        if (!response.ok) throw Error('远征资源加载失败')
        return response.json()
      }
      const [catalog, environment] = await Promise.all([
        read<ExpeditionCatalog>('catalog'),
        read<import('@arcadia-eternity/battle/sandbox').SandboxEnvironment>('runtime'),
      ])
      signal.throwIfAborted()
      if (battleSandbox === false) {
        // Only the shipped base pack supplies executable effects. Never evaluate runtime.json modules here.
        const [{ createOfficialContent }, { LocalBattleSystem }] = await Promise.all([
          import('@arcadia-eternity/data-pack-base/effects'),
          import('@arcadia-eternity/battle/host'),
        ])
        signal.throwIfAborted()
        const content = createOfficialContent(environment.data, environment.revision)
        return {
          catalog,
          environment,
          async create(input, signal) {
            signal.throwIfAborted()
            const [first, second] = content.parsePlayers(input.players, {
              controllers: input.controllers,
              aiPlayerIds: input.aiPlayerIds,
              individualValueMax: input.options?.individualValueMax,
              enhancementActive: input.options?.enhancementActive === true,
            })
            return new LocalBattleSystem(content.createBattle(first, second, input.options), content, input.hostOptions)
          },
        }
      }
      const { getBattleWorkers } = await import('../../services/sandboxBattleWorkers')
      const worker = await getBattleWorkers().prepareEnvironment(environment, undefined, signal)
      const release = () => void worker.cleanup().catch(() => {})
      if (signal.aborted) release()
      signal.throwIfAborted()
      signal.addEventListener('abort', release, { once: true })
      return {
        catalog,
        environment,
        create(input, signal) {
          // startPrepared takes over cancellation for the live session.
          signal.removeEventListener('abort', release)
          return worker.startPrepared(input, signal)
        },
      }
    },
    async animate(element, art, reverse, signal) {
      const [movie, container] = await Promise.all([
        readResourceBytes(art.movie, { signal, cache: 'default', maxBytes: 16 * 1024 * 1024 }),
        readSwfContainer(signal),
      ])
      signal.throwIfAborted()
      if (sha256Hex(movie) !== art.hash) throw Error('动画校验失败')
      const player = createSwfPlayer(
        element,
        event => {
          if (event.type === 'error') element.hidden = true
        },
        playback,
      )
      signal.addEventListener('abort', () => player.dispose(), { once: true })
      try {
        const states = await player.load({ movie: movie.slice().buffer, container })
        signal.throwIfAborted()
        player.configure({ width: 1000, height: 600, reverse })
        await player.setState('待机')
        return {
          play(state) {
            if (states.includes(state))
              void player.setState(state).catch(() => {
                element.hidden = true
              })
          },
        }
      } catch (error) {
        player.dispose()
        throw error
      }
    },
  }
}

export const browserHost = createBrowserHost({ battleSandbox: false, swfSandbox: false })

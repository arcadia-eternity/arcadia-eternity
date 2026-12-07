import type { Arena } from 'quickjs-emscripten-sync'

/** Version adapter for quickjs-emscripten-sync 1.11.0 (pinned in package.json).
 * Arena.unregister only releases explicit identity registrations: its automatic
 * marshalling map also owns views, accessors and callback handles. Keep this
 * integration here until Arena exposes a public scoped-lifetime API.
 */
/** Marshal the projection exactly as expose() does, without a temporary global.
 * The identity table owns a separate handle from the automatic marshalling map,
 * just as register(original, code) owns the handle returned by evalCode(code).
 */
export function registerArenaProjection(arena: Arena, original: object, view: object): void {
  if (arena._registeredMap.has(original)) return
  const [handle, disposable] = arena._marshal(view)
  const identity = disposable ? handle : handle.dup()
  try {
    arena.register(original, identity)
    // Handle registrations normally borrow ownership. Match the string overload
    // so unregister(original) releases this copy even at a callback boundary.
    if (arena._registeredMap.get(original) !== identity) throw new Error('Effect projection could not be registered')
    arena._registeredMapDispose.add(original)
  } catch (error) {
    if (identity.alive) identity.dispose()
    throw error
  }
}

export function checkpointArena(arena: Arena) {
  return {
    marshalled: new Set(arena._map.keys()),
    registered: new Set(arena._registeredMap.keys()),
    synchronized: new Set(arena._sync),
    transient: new Set(arena._transientHandles),
  }
}
export type ArenaCheckpoint = ReturnType<typeof checkpointArena>

function releaseArenaCheckpoint(arena: Arena, references: ArenaCheckpoint): void {
  for (const key of references.registered) arena.unregister(key, true)
  for (const key of references.marshalled) arena._map.delete(key, true)
  for (const value of references.synchronized) arena._sync.delete(value)
  for (const handle of references.transient) {
    if (arena._transientHandles.delete(handle) && handle.alive) handle.dispose()
  }
}

/** Track additions as they happen, so a callback never scans the prepared catalog. */
export class ArenaCallbackScopes {
  private current?: ArenaCheckpoint
  private readonly scopes: ArenaCheckpoint[] = []

  constructor(private readonly arena: Arena) {
    const trackMap = (map: Arena['_map'], kind: 'marshalled' | 'registered') => {
      const set = map.set.bind(map)
      map.set = (key, handle, alias, aliasHandle) => {
        // Only a newly inserted identity advances the pinned VMMap sequence.
        const nextId = map._nextId
        const result = set(key, handle, alias, aliasHandle)
        if (map._nextId !== nextId) this.current?.[kind].add(key)
        return result
      }
    }
    const trackSet = <T>(set: Set<T>, additions: (references: ArenaCheckpoint) => Set<T>) => {
      const add = set.add.bind(set)
      set.add = value => {
        if (this.current && !set.has(value)) additions(this.current).add(value)
        return add(value)
      }
    }
    trackMap(arena._map, 'marshalled')
    trackMap(arena._registeredMap, 'registered')
    trackSet(arena._sync, references => references.synchronized)
    trackSet(arena._transientHandles, references => references.transient)
  }

  run<T>(operation: () => T): T {
    const previous = this.current
    const references: ArenaCheckpoint = {
      marshalled: new Set(),
      registered: new Set(),
      synchronized: new Set(),
      transient: new Set(),
    }
    this.current = references
    this.scopes.push(references)
    try {
      return operation()
    } finally {
      this.current = previous
      this.scopes.pop()
      releaseArenaCheckpoint(this.arena, references)
    }
  }

  /** A guest function adopted by the SDK can be invoked after its factory returns. */
  preserveGuestFunction(value: object): void {
    if (!this.scopes.length) return
    const map = this.arena._map
    const raw = this.arena._unwrap(value)
    const id = map._keyToId.get(value) ?? map._key2ToId.get(raw)
    if (id === undefined) return
    const key = map._idToKey.get(id)
    for (const scope of this.scopes) {
      scope.marshalled.delete(key)
      scope.synchronized.delete(raw)
    }
  }

  /** SDK identities owned by the session survive every active callback scope. */
  preserve<T>(operation: () => T): T {
    const previous = this.current
    this.current = undefined
    try {
      return operation()
    } finally {
      this.current = previous
    }
  }
}

/** Called only after the native battle and its subscriptions have cleaned up. */
export function releaseArenaSession(arena: Arena, checkpoint: ArenaCheckpoint): void {
  function additions<T>(values: Iterable<T>, baseline: Set<T>): Set<T> {
    return new Set([...values].filter(value => !baseline.has(value)))
  }
  releaseArenaCheckpoint(arena, {
    registered: additions(arena._registeredMap.keys(), checkpoint.registered),
    marshalled: additions(arena._map.keys(), checkpoint.marshalled),
    synchronized: additions(arena._sync, checkpoint.synchronized),
    transient: additions(arena._transientHandles, checkpoint.transient),
  })
  arena._temporalSync.clear()
  if (
    arena._map.size !== checkpoint.marshalled.size ||
    arena._registeredMap.size !== checkpoint.registered.size ||
    arena._sync.size !== checkpoint.synchronized.size ||
    arena._transientHandles.size !== checkpoint.transient.size
  )
    throw new Error('Effect session did not release its Arena references')
}

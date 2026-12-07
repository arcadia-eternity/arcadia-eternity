import { domainFields, parameterMethods } from './projection'
import { Arena } from 'quickjs-emscripten-sync'
import { ArenaCallbackScopes, registerArenaProjection } from './arena-session'
import * as sdk from '../../authoring'
import { Battle } from '../engine/battle'
import { getDamageEvaluation } from '../engine/phase/damage'
import { Context } from '../engine/context'
import { Pet } from '../engine/pet'
import { Player } from '../engine/player'
import { BaseMark, MarkInstanceImpl } from '../engine/mark'
import { BaseSkill, SkillInstance } from '../engine/skill'
import { Effect } from '../engine/effect'
import { ParameterCatalog } from '../engine/content/parameters'
import { SandboxFault, type SandboxPolicy } from './contracts'

type Fn = (...args: unknown[]) => unknown
type Scope = {
  active: boolean
  readonly values: object[]
  arrays?: WeakMap<readonly unknown[], unknown[]>
}
const isClassConstructor = (value: Fn) => /^class(?:\s|\{)/.test(Function.prototype.toString.call(value))
const isParameterSchemaFactory = (value: unknown) =>
  value === sdk.scalarParameterSchema || value === sdk.numberParameterSchema
const domainClasses = [Pet, Player, Battle, MarkInstanceImpl, Context, BaseMark, BaseSkill, SkillInstance, Effect]
const denied = new Set(['constructor', 'prototype', '__proto__', 'caller', 'callee', 'arguments'])
function frame(value: object): boolean {
  return typeof Reflect.get(value, 'read') === 'function' && !!Reflect.get(value, 'ops')
}
/** SDK-specific projections and canonical registrations. Arena owns marshalling, proxies and handles. */
export class ArenaEffectSdk {
  private readonly canonical = new WeakSet<object>()
  private readonly parameterSchemas = new WeakSet<object>()
  private readonly parameterDefinitions = new WeakSet<object>()
  private readonly callbacks = new WeakMap<Fn, Fn>()
  // Arena marshals callbacks by identity. All projected writes reject through the same adapter.
  private readonly denyWrite = () =>
    this.reject(new SandboxFault('permission', 'sdk', 'Use SDK operations to modify battle state'))
  private readonly callbackScopes: ArenaCallbackScopes
  private count = 0
  private activeScope?: Scope
  private session?: Scope & { callbacks: Fn[]; users: number }
  constructor(
    private readonly arena: Arena,
    private readonly policy: SandboxPolicy,
    private readonly run: <T>(operation: () => T) => T,
    private readonly reject: (error: unknown) => never,
  ) {
    this.callbackScopes = new ArenaCallbackScopes(arena)
  }
  beginSession(): void {
    if (this.activeScope) throw new Error('Effect callback is still active')
    if (this.session) {
      this.session.users++
      return
    }
    this.session = { active: true, values: [], callbacks: [], users: 1 }
  }
  endSession(): void {
    if (!this.session || this.activeScope) throw new Error('Effect session is not idle')
    this.session.users--
    if (this.session.users) return
    this.session.active = false
    for (const value of this.session.values) {
      if (this.canonical.delete(value)) this.count--
    }
    for (const callback of this.session.callbacks) this.callbacks.delete(callback)
    this.session.values.length = 0
    this.session.callbacks.length = 0
    this.session = undefined
  }
  isCanonical(value: unknown): value is object {
    return !!value && (typeof value === 'object' || typeof value === 'function') && this.canonical.has(value)
  }
  private register(original: object, view: object, scope?: Scope): void {
    if (++this.count > this.policy.retainedObjects) this.reject(new SandboxFault('budget', 'sdk', 'SDK object limit'))
    if (scope) {
      registerArenaProjection(this.arena, original, view)
      scope.values.push(original)
    } else {
      this.callbackScopes.preserve(() => registerArenaProjection(this.arena, original, view))
      this.session?.values.push(original)
    }
    this.canonical.add(original)
  }
  /** Guest records may contain canonical parameters/selectors. Preserve those identities when reading records. */
  private input(value: unknown, depth = 0): unknown {
    if (depth > 24) return this.reject(new SandboxFault('budget', 'sdk', 'SDK argument nesting limit'))
    if (!value || (typeof value !== 'object' && typeof value !== 'function')) return value
    if (this.canonical.has(value)) return value
    if (typeof value === 'function') {
      const fn = value as Fn
      let callback = this.callbacks.get(fn)
      if (!callback) {
        this.callbackScopes.preserveGuestFunction(fn)
        const session = this.session
        callback = (...args) =>
          this.run(() =>
            this.callbackScopes.run(() => {
              if (session && !session.active)
                return this.reject(new SandboxFault('permission', 'sdk', 'Expired effect session'))
              const previous = this.activeScope
              const scope: Scope = {
                active: true,
                values: [],
              }
              this.activeScope = scope
              try {
                for (const arg of args) this.output(arg, scope)
                const result: unknown = fn(...args)
                if (result && typeof Reflect.get(Object(result), 'then') === 'function')
                  this.reject(new SandboxFault('execution', 'sdk', 'Effect callbacks must be synchronous'))
                return this.input(result)
              } finally {
                scope.active = false
                this.activeScope = previous
                for (const item of scope.values) {
                  this.canonical.delete(item)
                  this.count--
                }
              }
            }),
          )
        this.callbacks.set(fn, callback)
        this.session?.callbacks.push(fn)
      }
      return callback
    }
    if (value instanceof Map || value instanceof Set) return value
    if (Array.isArray(value)) {
      if (value.length > 5000) return this.reject(new SandboxFault('budget', 'sdk', 'SDK collection limit'))
      return value.map(item => this.input(item, depth + 1))
    }
    if (Reflect.ownKeys(value).length > 5000) return this.reject(new SandboxFault('budget', 'sdk', 'SDK record limit'))
    return Object.fromEntries(
      Reflect.ownKeys(value).map(key => {
        if (typeof key === 'string' && denied.has(key))
          return this.reject(new SandboxFault('permission', 'sdk', 'SDK argument key denied'))
        return [key, this.input(Reflect.get(value, key), depth + 1)]
      }),
    )
  }
  output<T>(value: T, scope: Scope | undefined = this.activeScope, ephemeral = false): T {
    if (!value || (typeof value !== 'object' && typeof value !== 'function') || this.canonical.has(value as object))
      return value
    if (Array.isArray(value)) {
      // Arena caches marshalled arrays by identity. Their elements may hold views
      // which expire after the callback, so marshal a distinct array per frame.
      if (ephemeral && scope) {
        const arrays = (scope.arrays ??= new WeakMap())
        let view = arrays.get(value)
        if (!view) {
          view = []
          arrays.set(value, view)
          for (const item of value) view.push(this.output(item, scope, true))
        }
        return view as T
      }
      for (const item of value) this.output(item, scope, ephemeral)
      return value
    }
    if (value instanceof Map || value instanceof Set) {
      for (const item of value.values()) this.output(item, scope, ephemeral)
      return value
    }
    if (typeof value === 'function') {
      const session = this.session
      const fn = value as Fn
      const isClass = isClassConstructor(fn)
      const allowedConstructor = value === ParameterCatalog
      const callable = (...args: unknown[]) =>
        this.run(() => {
          if (session && !session.active)
            return this.reject(new SandboxFault('permission', 'sdk', 'Expired effect session'))
          if (ephemeral && scope && !scope.active)
            return this.reject(new SandboxFault('permission', 'sdk', 'Expired effect frame'))
          // The data-only factory copies descriptors itself so accessors cannot be read by input().
          const input = value === sdk.scalarParameterSchema ? args : args.map(arg => this.input(arg))
          if (isClass && !allowedConstructor)
            return this.reject(new SandboxFault('permission', 'sdk', 'Domain construction denied'))
          if (isClass && getDamageEvaluation())
            return this.reject(
              new SandboxFault('permission', 'sdk', 'Cannot construct host objects during damage evaluation'),
            )
          if (value === sdk.defineParameter) {
            const definition = input[0] as Partial<Parameters<typeof sdk.defineParameter>[0]> | undefined
            if (
              !definition?.schema ||
              !definition.effectiveSchema ||
              !this.parameterSchemas.has(definition.schema) ||
              !this.parameterSchemas.has(definition.effectiveSchema)
            )
              return this.reject(new SandboxFault('permission', 'sdk', 'Expected SDK-created parameter schemas'))
          }
          if (allowedConstructor) {
            const definitions = input[0]
            if (!Array.isArray(definitions) || definitions.some(item => !this.parameterDefinitions.has(item)))
              return this.reject(new SandboxFault('permission', 'sdk', 'Expected SDK-created parameter definitions'))
          }
          const result = isClass ? Reflect.construct(fn, input) : fn(...input)
          // A guest can pass a schema handle back to the SDK without receiving its validator.
          if (isParameterSchemaFactory(value)) {
            this.parameterSchemas.add(result as object)
            this.register(result as object, Object.freeze(Object.create(null)))
            return result
          }
          if (value === sdk.defineParameter) this.parameterDefinitions.add(result as object)
          return ephemeral ? this.output(result, scope, true) : this.output(result)
        })
      if (isClass) Object.defineProperty(callable, Symbol.hasInstance, { value: (item: unknown) => item instanceof fn })
      this.register(fn, callable, ephemeral ? scope : undefined)
      return value
    }
    const original = value as object
    const session = this.session
    const isDomain = domainClasses.some(Class => original instanceof Class),
      isFrame = frame(original)
    const temporary = isFrame || original instanceof Context || (ephemeral && !isDomain)
    const keys: readonly PropertyKey[] = isFrame
      ? ['trigger', 'parent', 'read', 'getEffectState', 'ops']
      : isDomain
        ? domainFields
        : original instanceof ParameterCatalog
          ? parameterMethods
          : Reflect.ownKeys(original)
    const view: Record<PropertyKey, unknown> = Object.create(null) as Record<PropertyKey, unknown>
    const members = new Map<PropertyKey, Fn>()
    // Register before visiting children: owner/source graphs may be cyclic.
    for (const key of new Set(keys)) {
      if (typeof key === 'string' && (key.startsWith('_') || denied.has(key))) continue
      if (!(key in original)) continue
      Object.defineProperty(view, key, {
        enumerable: true,
        configurable: false,
        get: () =>
          this.run(() => {
            if (session && !session.active)
              return this.reject(new SandboxFault('permission', 'sdk', 'Expired effect session'))
            if (temporary && !scope?.active)
              return this.reject(new SandboxFault('permission', 'sdk', 'Expired effect frame'))
            const member: unknown = Reflect.get(original, key, original)
            if (typeof member === 'function') {
              if (isDomain) return this.reject(new SandboxFault('permission', 'sdk', 'Direct domain methods denied'))
              // These free functions have dedicated argument and result handling by identity.
              if (
                member === sdk.defineParameter ||
                isParameterSchemaFactory(member) ||
                isClassConstructor(member as Fn)
              )
                return this.output(member)
              if (!members.has(key)) {
                members.set(key, (...args) => {
                  return Reflect.apply(member, original, args)
                })
              }
              return this.output(members.get(key)!, temporary ? scope : undefined, temporary)
            }
            return this.output(member, temporary ? scope : undefined, temporary)
          }),
        set: this.denyWrite,
      })
    }
    this.register(original, view, temporary ? scope : undefined)
    return value
  }
  expose(): void {
    this.output(sdk)
    this.arena.expose({ sdk })
  }
}

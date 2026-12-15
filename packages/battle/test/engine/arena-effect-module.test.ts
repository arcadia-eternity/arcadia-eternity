import { applyEffect } from '../../src/engine/phase/effectExecution'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import * as sdk from '../../authoring'
import { ArenaEffectModule, sandboxPolicy, type SandboxPolicy, type EffectModuleArtifact } from '../../sandbox'
import { browserSandboxPolicy } from '../../src/sandbox/contracts'
import {
  codeEffectDefinition,
  addMark,
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  compileBehaviorUse,
  EffectContext,
  EffectTrigger,
  TurnContext,
  setGlobalLogger,
  type baseMarkId,
} from '../../engine'
import { makeScenario } from './scenario'

const modules: ArenaEffectModule[] = [],
  battles: ReturnType<typeof makeScenario>['battle'][] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  for (const module of modules.splice(0)) module.dispose()
})
const artifact = (source: string): EffectModuleArtifact => ({
  format: 'arcadia.effect-module',
  version: 1,
  sdkApi: sdk.effectSdkApiVersion,
  packageId: 'test',
  source,
})

it('checks the source mark’s counting round through the injected SDK', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('counting-round'),sourceKind:'petMark',build:({effectId}) =>
      sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.OnMarkCreated,sdk.EffectTrigger.TurnEnd],
        when:sdk.conditions.markInCountingRound,apply(ctx) {
          sdk.targets.ownerPet.apply(sdk.ops.heal(10))(ctx);
        }})
    })];
  }`)
  const id = 'fixture/sandbox-counting-round' as baseMarkId
  const base = new BaseMark(id, [], {
    ...new BaseMark(id, []).config,
    duration: 1,
    persistent: false,
    durationClock: { kind: 'globalRound', start: 'nextRound' },
  })
  const f = compile(module, [base], base)
  const holder = f.a.activePet
  base.effects.push(f.effect)
  holder.currentHp = 40
  addMark(new AddMarkContext(f.ctx, holder, base))
  expect(holder.currentHp).toBe(40)
  const mark = holder.marks[0]
  const eligible = () =>
    f.battle.executionBudget.run(f.battle.currentTurn, () =>
      f.effect.condition!(new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnEnd, mark, f.effect)),
    )
  expect(eligible()).toBe(false)
  ++f.battle.currentTurn
  expect(eligible()).toBe(true)
  f.a.activePet = f.a.team[1]
  expect(eligible()).toBe(false)
  f.a.activePet = holder
  expect(eligible()).toBe(true)
})
async function prepare(source: string, policy: SandboxPolicy = sandboxPolicy) {
  const module = await ArenaEffectModule.prepare(artifact(source), policy)
  modules.push(module)
  return module
}
function compile(module: ArenaEffectModule, marks: BaseMark[] = [], sourceMark?: BaseMark) {
  const f = makeScenario()
  battles.push(f.battle)
  const exports = module.createEffects({
    sdk,
    marks: new Map(marks.map(mark => [mark.id, mark])),
    id: id => `test:${id}`,
  })
  const result = compileBehaviorUse(
    codeEffectDefinition(exports[0]),
    { useId: 'one', definitionId: exports[0].id },
    {
      owner: sourceMark
        ? { kind: 'petMark', id: sourceMark.id }
        : { kind: 'skill', id: f.a.activePet.skills[0].baseId },
      sourceMark,
      nativeExports: exports,
    },
  )
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics))
  result.parameters.install(f.battle.configSystem)
  const ctx = new EffectContext(
    new TurnContext(f.battle),
    EffectTrigger.TurnEnd,
    f.a.activePet.skills[0],
    result.effect,
  )
  return { ...f, effect: result.effect, ctx }
}
it('uses the injected SDK with canonical parameters and synchronous custom computations', async () => {
  const module = await prepare(`
    if ([typeof process,typeof fetch,typeof document,typeof Worker].some(x=>x!=='undefined')) throw Error('capability leak');
    if(Date.now()!==0 || new Date().getTime()!==0 || new Date().constructor.now()!==0)throw Error('ambient clock');
    export function createEffects({sdk,id}) {
      return [sdk.defineCodeEffect({ id:id('heal'),sourceKind:'skill',build:({effectId})=>{
        const amount=sdk.numberParam({default:12});
        return sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.TurnEnd],parameters:{amount},
          apply:sdk.targets.ownerPet.apply(sdk.ops.heal(amount.map(x=>x+1)))});
      }})];
    }
  `)
  const f = compile(module)
  f.a.activePet.currentHp = 40
  applyEffect(f.effect, f.ctx)
  expect(f.a.activePet.currentHp).toBe(53)
  expect(module.state).toBe('ready')
})

it('indexes the possible actions of sandbox callbacks while running only the selected action', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('custom'),sourceKind:'skill',build:({effectId})=>{
      const heal = sdk.targets.ownerPet.apply(sdk.ops.heal(7));
      const damage = sdk.targets.ownerPet.apply(sdk.ops.dealDamage(10));
      const drain = sdk.targets.ownerPet.apply(sdk.ops.lifesteal(25));
      const weaken = sdk.targets.skillTarget.apply(sdk.ops.changeStatStage('def',-1));
      return sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.TurnEnd],
        apply:sdk.actions.custom([heal,damage,drain,weaken], frame=>{
          const skill=frame.read(sdk.targets.selfSkills.first());
          if(!sdk.hasOperation({operation:'dealDamage',target:'self'})(skill))throw Error('missing conditional damage');
          if(!sdk.hasOperation({operation:'changeStatStage',stat:'def',direction:'down'})(skill))throw Error('missing stage');
          if(sdk.parametersOf(skill,{role:'lifestealPercent'})[0]?.defaultValue!==25)throw Error('missing drain');
          heal(frame);
        })});
    }})];
  }`)
  const fixture = compile(module)
  fixture.a.activePet.skills[0].effects.push(fixture.effect)
  fixture.a.activePet.currentHp = 40
  applyEffect(fixture.effect, fixture.ctx)
  expect(fixture.a.activePet.currentHp).toBe(47)
  expect(module.state).toBe('ready')
})

it('lets sandbox effects inspect the selected skill’s parameter declarations', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('inspect'),sourceKind:'skill',build:({effectId})=>{
      const stack=sdk.numberParam({default:3,tags:['skill_effect_stack'],markId:id('orb')});
      return sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.TurnEnd],parameters:{stack},
        operations:[{operation:'heal',target:'self'}],
        markRelations:[{operation:'add',target:'self',markId:id('orb'),parameters:{stack}}],apply(frame){
        const skill=frame.read(sdk.targets.selfSkills.first());
        const [action]=sdk.operationsOf(skill,'heal');
        if(action.effectId!==effectId||!sdk.hasOperation({operation:'heal',target:'self'})(skill))throw Error('wrong operation');
        const filter={operation:'add',target:'self',markId:id('orb')};
        const [relation]=sdk.skillMarkRelations(skill,filter);
        if(!sdk.hasMarkRelation(filter)(skill)||relation.parameters.stack[0].name!=='stack')throw Error('wrong relation');
        const [grant]=sdk.skillParameters(skill,{tag:'skill_effect_stack',markId:id('orb')});
        if (grant.effectId!==effectId || grant.name!=='stack' || grant.tags[0]!=='skill_effect_stack' || grant.markId!==id('orb'))
          throw Error('wrong parameter');
        sdk.targets.ownerPet.apply(sdk.ops.heal(grant.defaultValue))(frame);
      }});
    }})];
  }`)
  const fixture = compile(module)
  fixture.a.activePet.skills[0].effects.push(fixture.effect)
  fixture.a.activePet.currentHp = 40
  applyEffect(fixture.effect, fixture.ctx)
  expect(fixture.a.activePet.currentHp).toBe(43)
  expect(module.state).toBe('ready')
})

it('projects the applying pet and original skill into a sandbox mark effect', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('applier'),sourceKind:'petMark',build:({effectId}) =>
      sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.OnMarkCreated],apply(frame) {
        const source = frame.read(sdk.targets.sourceMark.first());
        const pet = frame.read(sdk.targets.markApplier.first());
        if (source.appliedBy.petId !== pet.id || source.appliedBy.skillInstanceId !== pet.skills[0].id)
          throw Error('wrong applier');
        sdk.targets.markApplier.apply(sdk.ops.heal(7))(frame);
        const damage = {credit:'markApplier',policy:{skillReactions:false}};
        sdk.targets.ownerPet.apply(sdk.ops.dealDamage(5,damage))(frame);
      }})
    })];
  }`)
  const base = new BaseMark('test:applier' as baseMarkId, [])
  const fixture = compile(module, [base], base)
  base.effects.push(fixture.effect)
  fixture.a.activePet.currentHp = 50
  const damage = vi.fn()
  fixture.battle.on(BattleMessageType.Damage, damage)
  addMark(new AddMarkContext(fixture.ctx, fixture.b.activePet, base))
  expect(fixture.a.activePet.currentHp).toBe(57)
  expect(damage).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      data: expect.objectContaining({
        actorId: fixture.a.activePet.id,
        source: fixture.b.activePet.marks[0].id,
        hpLoss: 5,
      }),
    }),
  )
  expect(module.state).toBe('ready')
})

it('passes checked damage points through sandbox selectors', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    const numbers = sdk.selectFrom([12, Number.MAX_SAFE_INTEGER]);
    const selected = numbers.select(sdk.damagePoints).all();
    const mapped = numbers.first().map(sdk.damagePoints);
    return [sdk.defineCodeEffect({id:id('damage-points'),sourceKind:'skill',build:({effectId}) =>
      sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.TurnEnd],
        when:frame => frame.read(mapped) === 12 && frame.read(selected)[1] === Number.MAX_SAFE_INTEGER,
        apply() {}
      })
    })];
  }`)
  const f = compile(module)
  expect(f.battle.executionBudget.run(f.battle.currentTurn, () => f.effect.condition!(f.ctx))).toBe(true)
})
it('rejects unsafe integer damage points from a sandbox effect module', async () => {
  const module = await prepare(`export function createEffects({sdk}) {
    sdk.damagePoints(9007199254740992);
    return [];
  }`)
  expect(() => module.createEffects({ sdk, marks: new Map(), id: id => id })).toThrow(
    'Expected nonnegative safe integer damage points',
  )
})
it('uses opaque SDK schemas and applies numeric defaults through a sandbox catalog', async () => {
  const module = await prepare(`export function createCatalog() {
    const schema=sdk.numberParameterSchema(0);
    if (schema.parse !== undefined || schema.min !== undefined || schema._zod !== undefined)
      throw Error('schema internals exposed');
    const parameter=sdk.defineParameter({ address:'amount', schema, effectiveSchema:sdk.numberParameterSchema(),
      operations:[sdk.ConfigModifierType.delta] });
    return { effects:new Map(), parameters:new Map([['amount',new sdk.ParameterCatalog([parameter])]]) };
  }`)
  const { battle } = makeScenario()
  battles.push(battle)
  const catalog = module.createCatalog(new Map()).parameters.get('amount')!
  catalog.install(battle.configSystem)
  expect(catalog.read(battle.configSystem, 'amount')).toBe(0)
})
it('rejects guest schema objects before calling their validators or defaults', async () => {
  const module = await prepare(`export function createCatalog() {
    const callback=()=>{ throw Error('guest schema callback ran'); };
    const schema={ safeParse:callback, _zod:{ def:{type:'number',defaultValue:callback}, run:callback } };
    sdk.defineParameter({ address:'amount', schema, effectiveSchema:sdk.numberParameterSchema(), operations:[] });
    return { effects:new Map(), parameters:new Map() };
  }`)
  expect(() => module.createCatalog(new Map())).toThrow('Expected SDK-created parameter schemas')
})
it('uses data-only scalar defaults and validated modifiers from an external behavior', async () => {
  const module = await prepare(`export function createEffects({ sdk, id }) {
    const { scalarParameterSchema: schema, ConfigModifierType: op } = sdk;
    const labelSchema = schema({ kind:'string', minLength:2, maxLength:4, startsWith:'g', default:'go' });
    const labelEffective = schema({ kind:'string', maxLength:12, includes:'go' });
    const modeSchema = schema({ kind:'intersection',
      left:{ kind:'string', maxLength:4 }, right:{ kind:'enum', values:['fast','slow'] }, default:'slow' });
    const boolSchema = schema({ kind:'boolean', default:false });
    const amountSchema = schema({ kind:'union', options:[{kind:'literal',value:0},
      { kind:'number', integer:true, minimum:2, exclusiveMaximum:6, multipleOf:2 }], default:0 });
    if (labelSchema.parse !== undefined || labelSchema._zod !== undefined) throw Error('schema internals exposed');
    return [sdk.defineCodeEffect({ id:id('scalars'), sourceKind:'skill', build({effectId}) {
      const label = sdk.stringParam({ schema:labelSchema, effectiveSchema:labelEffective, operations:[op.append, op.prepend] });
      const mode = sdk.stringParam({ schema:modeSchema });
      const enabled = sdk.booleanParam({ schema:boolSchema });
      const amount = sdk.numberParam({ schema:amountSchema });
      const address = name => sdk.parameterAddress(effectId,'parameters',name);
      return { id:effectId, triggers:[sdk.EffectTrigger.TurnEnd], parameters:{label,mode,enabled,amount}, apply(frame) {
        if (frame.read(label) !== 'go' || frame.read(mode) !== 'slow' || frame.read(enabled) !== false || frame.read(amount) !== 0)
          throw Error('incorrect defaults');
        const catalog = sdk.effectParameters(frame);
        const pet = sdk.targets.ownerPet;
        pet.apply(sdk.ops.addParameterModifier(catalog, address('label'), 'append', '!'))(frame);
        pet.apply(sdk.ops.addParameterModifier(catalog, address('label'), 'prepend', 'pre:'))(frame);
        pet.apply(sdk.ops.setParameter(catalog, address('mode'), 'fast'))(frame);
        pet.apply(sdk.ops.addParameterModifier(catalog, address('enabled'), 'override', true))(frame);
        pet.apply(sdk.ops.addParameterModifier(catalog, address('amount'), 'delta', 4))(frame);
        if (frame.read(label) !== 'pre:go!' || frame.read(mode) !== 'fast' || frame.read(enabled) !== true || frame.read(amount) !== 4)
          throw Error('incorrect modifiers');
        sdk.targets.ownerPet.apply(sdk.ops.heal(frame.read(amount)))(frame);
      } };
    } })];
  }`)
  const f = compile(module)
  f.a.activePet.currentHp = 40
  applyEffect(f.effect, f.ctx)
  expect(module.state).toBe('ready')
  expect(f.a.activePet.currentHp).toBe(44)
})

it.each([
  [`{kind:'number', get minimum() { throw Error('guest accessor ran'); }}`, 'requires plain data'],
  [`{kind:'number', minimum:()=>{ throw Error('guest callback ran'); }}`, 'requires plain data'],
  [`{kind:'string', pattern:'(a+)+$'}`, 'Invalid scalar parameter schema'],
  [`{kind:'object'}`, 'Invalid scalar parameter schema'],
])('rejects unsupported scalar schema input without executing it', async (spec, error) => {
  const module = await prepare(
    `export function createEffects({sdk}) { sdk.scalarParameterSchema(${spec}); return []; }`,
  )
  expect(() => module.createEffects({ sdk, id: id => id, marks: new Map() })).toThrow(error)
})
it('passes only the current selection member to sandbox predicates and projections', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    const selected = sdk.selectFrom([1, 2, 3, 4])
      .where(function (value) { return arguments.length === 1 && value % 2 === 0; })
      .select(function (value) { return arguments.length === 1 ? value + 1 : -1; })
      .all();
    return [sdk.defineCodeEffect({id:id('select'),sourceKind:'skill',build:({effectId}) =>
      sdk.defineEffect({id:effectId,triggers:[sdk.EffectTrigger.TurnEnd],
        when:frame => frame.read(selected).join(',') === '3,5',
        apply() {}
      })
    })];
  }`)
  const f = compile(module)
  expect(f.battle.executionBudget.run(f.battle.currentTurn, () => f.effect.condition!(f.ctx))).toBe(true)
})
it.each([
  { host: 'browser', policy: browserSandboxPolicy, delay: 2_500, succeeds: true },
  { host: 'browser', policy: browserSandboxPolicy, delay: 4_001, succeeds: false },
  { host: 'server', policy: sandboxPolicy, delay: 750, succeeds: true },
  { host: 'server', policy: sandboxPolicy, delay: 2_001, succeeds: false },
])('enforces the $host effect deadline after a $delay ms scheduling delay', async ({ policy, delay, succeeds }) => {
  const module = await prepare(
    `export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('read'),sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],
      when: ctx => ctx.parent.battle.currentTurn >= 0, apply() {}
    })];
  }`,
    policy,
  )
  const f = compile(module)
  const clock = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(delay)
  try {
    const condition = () => f.effect.condition!(f.ctx)
    if (succeeds) expect(condition()).toBe(true)
    else expect(condition).toThrow(/deadline/)
    expect(module.state).toBe(succeeds ? 'ready' : 'faulted')
  } finally {
    clock.mockRestore()
  }
})
it('reads current domain state independently on each callback', async () => {
  const module = await prepare(`
    export function createEffects({sdk,id}) {
      return [sdk.defineCodeEffect({id:id('read'),sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],
        apply(ctx){
          const pet=ctx.read(sdk.targets.ownerPet.first());
          if(pet!==ctx.read(sdk.targets.ownerPet.first()))throw Error('identity');
          sdk.ops.heal(pet.currentHp / 10)(ctx,[pet]);
        }
      })];
    }`)
  const f = compile(module)
  f.a.activePet.currentHp = 40
  applyEffect(f.effect, f.ctx)
  expect(f.a.activePet.currentHp).toBe(44)
  f.a.activePet.currentHp = 30
  const next = new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnEnd, f.a.activePet.skills[0], f.effect)
  applyEffect(f.effect, next)
  expect(f.a.activePet.currentHp).toBe(33)
  expect(module.state).toBe('ready')
})
it('uses native SDK healing and the battle RNG through scoped domain capabilities', async () => {
  const module = await prepare(`export function createEffects({sdk,id}){
    return [sdk.defineCodeEffect({id:id('native-heal'),sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],
      apply(ctx){const pet=ctx.read(sdk.targets.ownerPet.first());if(pet instanceof sdk.Pet)
        sdk.ops.heal(sdk.values.randomInt(3,3))(ctx,[pet]);
      }})]
  }`)
  const f = compile(module)
  f.a.activePet.currentHp = 40
  applyEffect(f.effect, f.ctx)
  expect(f.a.activePet.currentHp).toBe(43)
})
it('resolves damage and the mark lifecycle through SDK operators', async () => {
  const base = new BaseMark('test:stack' as sdk.baseMarkId, [])
  const module = await prepare(`export function createEffects({sdk,id,marks}) {
    for (const key of ['dealDamage','heal','changeRage','addMark','removeMark','consumeMarkStacks','transferMarks','setEffectState','DamageContext','createContentCatalog']) {
      if (key in sdk) throw Error('Unexpected SDK export: '+key);
    }
    const hits = sdk.defineEffectState({id:id('hits'),type:'number',default:0});
    const base = marks.get(id('stack'));
    return [sdk.defineCodeEffect({id:id('phases'),sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],
      apply(ctx) {
        const pet = ctx.read(sdk.targets.ownerPet.first());
        if (pet.setOwner || ctx.parent.battle.applyEffects || base.createInstance || globalThis.core)
          throw Error('Unexpected host access');
        ctx.ops.setEffectState(hits,ctx.getEffectState(hits)+1);
        sdk.ops.dealDamage(ctx.getEffectState(hits)*5)(ctx,[pet]);
        sdk.ops.addMark(base)(ctx,[pet]);
        const mark = pet.marks.find(mark => mark.base === base);
        sdk.ops.transferMarks(sdk.selectFrom([mark]).all())(ctx,[pet.owner.team[1]]);
        if (mark.owner !== pet.owner.team[1]) throw Error('Transfer failed');
        sdk.ops.consumeStacks(1)(ctx,[mark]);
        if (mark.isActive) throw Error('Consumption failed');
        sdk.contexts.battle.apply(sdk.ops.addMark(base))(ctx);
        const battle = ctx.read(sdk.contexts.battle.first());
        sdk.ops.removeMark()(ctx,[battle.marks.find(mark => mark.base === base)]);
      }
    })];
  }`)
  const f = compile(module, [base])
  const pet = f.a.activePet
  const hp = pet.currentHp
  applyEffect(f.effect, f.ctx)
  expect(pet.currentHp).toBe(hp - 5)
  for (const owner of [f.battle, ...f.a.team]) expect(owner.marks.some(mark => mark.base === base)).toBe(false)
})
it('latches denied writes even if author code catches the exception', async () => {
  const module = await prepare(`export function createEffects({sdk,id}){return [sdk.defineCodeEffect({id:id('write'),
    sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],apply(ctx){try{ctx.read(sdk.targets.ownerPet.first()).currentHp=0}catch{}}})]}`)
  const f = compile(module),
    hp = f.a.activePet.currentHp
  expect(() => applyEffect(f.effect, f.ctx)).toThrow()
  expect(f.a.activePet.currentHp).toBe(hp)
  expect(module.state).toBe('faulted')
})
it('interrupts top-level loops and detached promise jobs', async () => {
  for (const source of [
    'for(;;){}',
    'const f=()=>Promise.resolve().then(f);f(); export function createEffects(){return []}',
  ])
    await expect(ArenaEffectModule.prepare(artifact(source), { ...sandboxPolicy, prepareMs: 30 })).rejects.toThrow()
})
it('lets a host extend the catalog deadline separately from ordinary module preparation', async () => {
  const module = await prepare(`
    export function createCatalog() { return { effects: new Map(), parameters: new Map() }; }
    export function createEffects() { return []; }
  `)
  const clock = vi.spyOn(performance, 'now')
  try {
    clock.mockReturnValueOnce(0).mockReturnValue(30_000)
    expect(module.createCatalog(new Map(), undefined, 40_000).effects.size).toBe(0)
    expect(() => module.createCatalog(new Map(), undefined, 40_001)).toThrow(/Invalid catalog time limit/)

    clock.mockReturnValueOnce(0).mockReturnValue(12_000)
    expect(module.createEffects({ sdk, marks: new Map(), id: id => id })).toEqual([])
    clock.mockReturnValueOnce(0).mockReturnValue(15_001)
    expect(() => module.createEffects({ sdk, marks: new Map(), id: id => id })).toThrow(/budget exceeded/)
  } finally {
    clock.mockRestore()
  }
})
it('rejects deliberately retained callback contexts after their scope expires', async () => {
  const module = await prepare(`let saved;
    export function createEffects({sdk,id}){return [sdk.defineCodeEffect({id:id('expired'),
      sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],apply(ctx){
        if(saved) { try { saved.parent } catch {} } else saved=ctx;
      }})]}`)
  const f = compile(module)
  applyEffect(f.effect, f.ctx)
  // Each trigger supplies a new invocation context. Retaining a previous one must fail closed.
  const next = new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnEnd, f.a.activePet.skills[0], f.effect)
  expect(() => applyEffect(f.effect, next)).toThrow(/Expired/)
  expect(module.state).toBe('faulted')
})

it.each(['new sdk.Pet()', 'new sdk.BaseMark()'])('rejects host-only construction: %s', async expression => {
  const module = await prepare(`export function createEffects({sdk}) { ${expression}; return [] }`)
  expect(() => module.createEffects({ sdk, marks: new Map(), id: id => id })).toThrow('Domain construction denied')
  expect(module.state).toBe('faulted')
})

it('reduces rage through the native context and dispatches loss events', async () => {
  const module = await prepare(`export function createEffects({sdk,id}) {
    return [sdk.defineCodeEffect({id:id('reduce-rage'),sourceKind:'skill',triggers:[sdk.EffectTrigger.TurnEnd],
      apply(ctx) {
        const pet = ctx.read(sdk.targets.ownerPet.first());
        if (pet instanceof sdk.Pet && pet.owner) {
          sdk.ops.reduceRage(12)(ctx,[pet.owner]);
        }
      }
    })];
  }`)
  const f = compile(module)
  f.a.currentRage = 50
  const dispatch = vi.spyOn(f.battle, 'applyEffects')
  applyEffect(f.effect, f.ctx)
  expect(f.a.currentRage).toBe(38)
  expect(dispatch.mock.calls.map(call => call[1])).toEqual([EffectTrigger.BeforeRageLoss, EffectTrigger.OnRageLoss])
  expect(module.state).toBe('ready')
})

// Included in tsconfig.json; never execute invalid author programs.
function injectedSdkTypeContract({ sdk: injected }: sdk.CodeEffectModuleContext, candidate: unknown) {
  // @ts-expect-error Host lifecycle functions are unavailable to effects.
  void injected.setGlobalLogger
  // @ts-expect-error Effects change rage through ops.
  void injected.changeRage
  if (candidate instanceof injected.Pet) {
    // @ts-expect-error Effects cannot change a pet's ownership.
    void candidate.damage
  }
  injected.defineCodeEffect({
    id: 'test:rage',
    sourceKind: 'skill',
    triggers: [injected.EffectTrigger.TurnEnd],
    apply: injected.targets.selfPlayer.apply(injected.ops.reduceRage(12)),
  })
}
void injectedSdkTypeContract

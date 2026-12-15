import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  BattleMessageType,
  BattlePhase,
  BattleStatus,
  DamageContext,
  DamageType,
  GameRng,
  TurnContext,
  UseSkillContext,
  attackScore,
  chooseAction,
  dealDamage,
  defaultPolicy,
  highestScore,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  type Battle,
  type BattlePolicy,
  type DecisionContext,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { loadBasePrototypeData } from './base-metadata'
import { makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'
import input from '../fixtures/official-switch.input.json'

const battles: Battle[] = []
const runs: Promise<void>[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  await Promise.all(runs.splice(0))
})

async function start(battle: Battle, resume = false) {
  battles.push(battle)
  runs.push(
    (resume ? battle.resumeBattle() : battle.startBattle()).catch(error => {
      if (error.message !== 'Battle cancelled') throw error
    }),
  )
  await battle.waitForInputReady()
}

it('settles the same actions identically with external input or a policy that takes extra draws', async () => {
  const fixture = makeScenario()
  const catalog = catalogFor(fixture)
  const initial = snapshotBattle(fixture.battle, catalog, { boundary: 'initial' })
  await fixture.battle.cleanup()
  const play = async (policy?: BattlePolicy) => {
    const battle = restoreBattle(initial, catalog)
    battle.playerA.controller = policy
    const damage: unknown[] = []
    battle.on(BattleMessageType.Damage, message => damage.push(message.data.damage))
    await start(battle)
    if (!policy) expect(battle.setSelection(battle.playerA.getAvailableSkills()[0])).toBe(true)
    expect(battle.setSelection(battle.playerB.getAvailableSkills()[0])).toBe(true)
    await battle.waitForInputReady()
    expect(battle.currentTurn).toBe(1)
    expect(damage.length).toBeGreaterThan(0)
    const result = { damage, next: battle.random(), inputs: battle.getActionLog().filter(entry => entry.turn === 0) }
    await battle.cleanup()
    return result
  }
  const manual = await play()
  const automatic = await play({
    decide(context) {
      for (let index = 0; index < 12; index++) context.randomInt(0, 100)
      return context.actions.find(action => action.type === 'use-skill')!
    },
  })
  expect(automatic).toEqual(manual)
})

it('isolates both seats from battle rolls and resumes their streams after manual control', async () => {
  const fixture = makeScenario(0)
  const { battle } = fixture
  const catalog = catalogFor(fixture)
  await start(battle)
  const draw = (player: Player, count: number) => {
    const samples: number[] = []
    chooseAction(player, {
      decide(context) {
        for (let index = 0; index < count; index++) samples.push(context.randomInt(0, 65535))
        return context.actions[0]
      },
    })
    return samples
  }
  const first = new GameRng('0/ai/0')
  const second = new GameRng('0/ai/1')
  const expectedBattle = new GameRng(0)
  expect(draw(battle.playerA, 17)).toEqual(Array.from({ length: 17 }, () => first.nextInt(0, 65535)))
  expect(battle.random()).toBe(expectedBattle.next())
  expect(draw(battle.playerB, 3)).toEqual(Array.from({ length: 3 }, () => second.nextInt(0, 65535)))
  expect(battle.getActionLog()).toEqual([])
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  await battle.cleanup()
  const restored = restoreBattle(saved, catalog)
  await start(restored, true)
  expect(draw(restored.playerB, 4)).toEqual(Array.from({ length: 4 }, () => second.nextInt(0, 65535)))
  expect(draw(restored.playerA, 2)).toEqual(Array.from({ length: 2 }, () => first.nextInt(0, 65535)))
  expect(restored.random()).toBe(expectedBattle.next())
})

it('delegates a scripted opener, resumes the locked choice once and hands control back to the host', async () => {
  const decisions: DecisionContext[] = []
  const damage: unknown[] = []
  class Rival implements BattlePolicy {
    private readonly attack = highestScore(attackScore)

    decide(context: DecisionContext) {
      decisions.push(context)
      for (const message of context.readHistory?.({ type: BattleMessageType.Damage }).messages ?? [])
        damage.push(message.data)
      if (context.window === 'turn' && context.turn === 1) {
        const boost = context.actions.find(action =>
          context
            .skill(action)
            ?.operations.some(
              row => row.operation === 'changeStatStage' && row.stat === 'atk' && row.direction === 'up',
            ),
        )
        if (boost) return boost
      }
      return this.attack.decide(context)
    }
  }
  const policy = new Rival()
  const catalog = createOfficialContent(loadBasePrototypeData(), 'script/test', { policies: { rival: policy } })
  const teams = input.teams.map((team, index) => ({
    ...team,
    id: String(index).repeat(21),
    team: [{ ...team.team[0], maxHp: 3000, skills: ['skill_paida', 'skill_qili'] }],
  }))
  const [human, rival] = catalog.parsePlayers(teams, { controllers: { [teams[1].id]: 'rival' } })
  const battle = catalog.createBattle(human, rival, {
    rngSeed: 205,
    showHidden: true,
    history: true,
    timerConfig: { enabled: false },
  })
  await start(battle)
  expect(rival.selection).toMatchObject({ type: 'use-skill', skill: rival.activePet.skills[1].id })
  expect(decisions).toHaveLength(1)
  expect(decisions[0].opponent.active.skills?.every(skill => skill.isUnknown)).toBe(true)
  expect(decisions[0].opponent.active.stats).toBeUndefined()
  expect(decisions[0].opponent).not.toHaveProperty('selection')
  expect(Object.isFrozen(decisions[0].self.active.skills)).toBe(true)
  expect(() => decisions[0].randomInt(0, 1)).toThrow('closed')
  battle.emitMessage(BattleMessageType.TurnAction, { player: [rival.id] })
  expect(battle.getActionLog()).toHaveLength(1)
  const saved = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
  await battle.cleanup()
  const restored = catalog.restore(saved)
  await start(restored, true)
  expect(decisions).toHaveLength(1)
  expect(restored.playerB.controller).toBe(policy)
  expect(restored.playerB.selection).toEqual(rival.selection)
  const play = async () => {
    expect(restored.setSelection(restored.playerA.getAvailableSkills()[0])).toBe(true)
    await restored.waitForInputReady()
  }
  await play()
  expect(decisions.map(context => context.turn)).toEqual([1, 2])
  expect(damage).toHaveLength(1)
  expect(damage[0]).not.toHaveProperty('result')
  expect(restored.playerB.selection).toMatchObject({ type: 'use-skill', skill: rival.activePet.skills[0].id })
  restored.playerB.controller = undefined
  await play()
  expect(restored.playerB.selection).toBeNull()
  expect(restored.getActionLog()).toHaveLength(4)
  expect(
    restored.history
      .query(BattleMessageType.SkillUse)
      .all()
      .filter(message => message.data.user === rival.activePet.id)
      .map(message => message.data.baseSkill),
  ).toEqual(['skill_qili', 'skill_paida'])
})

it('only accepts the current seat’s candidates and excludes surrender, even on a fully visible host', () => {
  const { battle, a: first, b: second } = makeScenario()
  battles.push(battle)
  battle.status = BattleStatus.OnBattle
  battle.currentPhase = BattlePhase.SelectionPhase
  const privateMove = second.getAvailableSkills()[0]
  expect(battle.setSelection(privateMove)).toBe(true)
  expect(() => chooseAction(first, { decide: () => privateMove })).toThrow('unavailable')
  expect(() => chooseAction(first, { decide: context => context.actions[99] })).toThrow('unavailable')
  expect(
    chooseAction(first, {
      decide(context) {
        expect(context.opponent).not.toHaveProperty('selection')
        expect(context.actions.map(action => action.type)).toEqual(['use-skill', 'switch-pet'])
        return defaultPolicy.decide(context)
      },
    }),
  ).toEqual(first.getAvailableSkills()[0])
  expect(battle.getActionLog()).toHaveLength(1)
})

it('filters decision history using only public attribution', () => {
  const { battle, a: first, b: second } = makeScenario()
  battles.push(battle)
  battle.status = BattleStatus.OnBattle
  battle.currentPhase = BattlePhase.SelectionPhase
  const history = battle.history
  const skill = first.activePet.skills[0]
  const cast = new UseSkillContext(new TurnContext(battle), first, first.activePet, skill.target, skill)
  const cancelled = new DamageContext(cast, skill, second.activePet, 50, DamageType.Special)
  cancelled.available = false
  dealDamage(cancelled)
  const filter = { type: BattleMessageType.DamageFail, actorId: first.activePet.id } as const
  expect(history.read(filter).messages).toHaveLength(1)
  chooseAction(second, {
    decide(context) {
      expect(context.readHistory?.({ type: filter.type }).messages).toHaveLength(1)
      expect(context.readHistory?.(filter).messages).toHaveLength(0)
      return context.actions[0]
    },
  })
})

it('restores a legacy AI snapshot as a normal player with the default controller', async () => {
  const fixture = makeScenario()
  const catalog = catalogFor(fixture)
  const saved = snapshotBattle(fixture.battle, catalog, { boundary: 'initial' })
  await fixture.battle.cleanup()
  const legacy = saved.nodes.find(node => node.kind === 'Player' && node.fields.id === fixture.a.id)!
  legacy.kind = 'AIPlayer'
  legacy.fields.decisionPending = false
  legacy.fields.phaseChangeRegistered = true
  const restored = restoreBattle(saved, catalog)
  await start(restored)
  expect(restored.playerA.controller).toBe(defaultPolicy)
  expect(restored.getActionLog()).toHaveLength(1)
  expect(snapshotBattle(restored, catalog).nodes.some(node => node.kind === 'AIPlayer')).toBe(false)
})

it('requires a known policy identity on both sides of a snapshot', async () => {
  const fixture = makeScenario()
  const catalog = catalogFor(fixture)
  const policy: BattlePolicy = { decide: context => context.actions[0] }
  fixture.a.controller = policy
  const save = () => snapshotBattle(fixture.battle, catalog, { boundary: 'initial' })
  expect(save).toThrow('Unregistered battle policy')
  catalog.registerPolicy('custom', policy)
  const saved = save()
  await fixture.battle.cleanup()
  expect(() => restoreBattle(saved, catalogFor(fixture))).toThrow('Unknown battle policy')
})

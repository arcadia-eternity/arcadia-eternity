import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { defineSkillGems, gemOpening } from '../src/gems'
import { combatRelics, relicOpening } from '../src/standard/combatRelics'
import { shieldGems } from '../src/standard/shields'
import { createMember, depart } from '../src/run/party'
import { collect, newProfile } from '../src/profile/profile'
import { content, data } from './base'

const gems = defineSkillGems(shieldGems)
const expanded = combatRelics.extend(gems.extend(data))
const index = createContentIndex(expanded, 'shields', {
  effectIds: [...officialEffectIds, ...gems.effectIds, ...combatRelics.effectIds],
})
const catalog = createContentCatalog(
  expanded,
  index.revision,
  combatRelics.effects(gems.effects(createCatalog)),
  ({ marks }) => ({
    nativeExports: createEffects({ sdk, marks, id: k => k }),
  }),
)
const rewards = gems.rewards(index, officialEffectMarkRelations)
const base = {
  name: '迪兰',
  family: 'dilan',
  species: 'pet_dilan',
  nature: 'Hardy',
  level: 55,
  skills: ['skill_paida'],
  ivs: individualValueSpread(20),
}
const slap = 'skill_paida',
  focus = 'skill_qili',
  guard = 'skill_shuiliuhuti',
  splash = 'skill_sashui',
  heal = 'skill_zhiyu',
  blood = 'skill_shixue',
  greed = 'skill_tanlanzhiyi',
  wave = 'skill_feiliupubu'
const p1 = '012345678901234567890',
  p2 = '012345678901234567891'
function setup(
  skills: string[],
  gems: Record<string, string[]>,
  foeSkills = [focus],
  options: {
    hp?: number
    enemyHp?: number
    blocked?: boolean
    amplify?: boolean
    immune?: boolean
    enemyRage?: number
    foeLevel?: number
    rage?: number
  } = {},
) {
  const { family: _family, ...pet } = base
  const member = createMember(content, 'owner', { ...pet, skills })
  const foe = createMember(content, 'target', { ...pet, skills: foeSkills, level: options.foeLevel ?? pet.level })
  const input = {
    players: [
      { id: p1, name: '伙伴', team: [member] },
      { id: p2, name: '野生', team: [foe] },
    ],
    options: {
      timerConfig: { enabled: false },
      rngSeed: 'expedition-shields',
      opening: {
        players: { [p1]: { rage: options.rage ?? 65 }, [p2]: { rage: options.enemyRage ?? 65 } },
        pets: {
          [member.id]: {
            hp: options.hp,
            marks: [
              ...gemOpening({ ...member, gems }),
              ...(options.immune ? [{ baseId: 'mark_anfu' }] : []),
              ...(options.blocked ? [{ baseId: 'mark_siweikongjian' }] : []),
            ],
          },
          [foe.id]: {
            hp: options.enemyHp,
            marks: options.immune
              ? [{ baseId: 'mark_mianyiruohua' }]
              : options.amplify
                ? relicOpening(foe, content.rewards.benefits({ relics: { 'medical-amp': 1 } }))
                : [],
          },
        },
      },
    },
  }
  return () => new LocalBattleSystem(createHostBattle(catalog, input), catalog)
}
async function state(host: LocalBattleSystem) {
  const { selections } = await host.waitForPendingDecision()
  const [a, b] = (await host.getState(undefined, true)).players
  const owner = a.team![0],
    enemy = b.team![0]
  const option = (i: number, key: string) => {
    const id = [owner, enemy][i].skills!.find(m => m.baseId === key)?.id
    const found = selections[i].find(o => o.type === 'use-skill' && o.skill === id)
    if (!found) throw Error('Missing action ' + key)
    return found
  }
  return {
    owner,
    enemy,
    option,
    rage: a.rage,
    opponentRage: b.rage,
    shield: (id: string) => owner.marks.find(m => m.baseId === 'expedition/shield/' + id)?.stack,
  }
}
async function turn(host: LocalBattleSystem, move: string, reply = focus) {
  const { option } = await state(host)
  const failures: string[] = []
  const off = host.BattleEvent(e => {
    if (e.type === BattleMessageType.EffectApplyFail && e.data.effect.startsWith('expedition/'))
      failures.push(e.data.effect)
  })
  try {
    await host.submitAction(option(0, move))
    await host.submitAction(option(1, reply))
    const next = await state(host)
    expect(failures).toEqual([])
    return next
  } finally {
    off()
  }
}
async function play(factory: ReturnType<typeof setup>, body: (host: LocalBattleSystem) => Promise<void>) {
  const host = factory()
  try {
    await host.ready()
    await body(host)
  } finally {
    await host.cleanup()
  }
}

it('offers by declared effects and actual resource sources, not status/attack category alone', () => {
  const profile = collect(content, newProfile('shields'), base, 'starter')
  const { run } = depart(content, { run: null, attempts: 0, profile }, 'test', [base], {
    level: 55,
    budget: 10,
    stories: ['test'],
  })
  const member = run.team[0]
  const matches = (key: string) =>
    rewards
      .find(r => r.id === 'gem.' + key)!
      .targets(run)
      .map(t => t.split('/')[1])
  member.skills = [guard, heal, blood, splash, slap]
  expect(matches('ward')).toEqual([guard])
  expect(matches('overflow')).toEqual([heal])
  expect(matches('blood-armor')).toEqual([blood])
  expect(matches('cautery')).toEqual([splash, slap])
  expect(matches('rebound')).toEqual([])
  member.gems = { cover: [splash], 'resource-shuiliangchongzu': [slap] }
  expect(matches('rebound')).toEqual([])
  expect(matches('ward')).toEqual([guard, slap])
  member.gems = { ward: [guard] }
  expect(matches('rebound')).toEqual([guard])
  member.skills = [greed, wave, slap, heal, 'skill_xuezhiwaiyi']
  expect(matches('siphon')).toEqual([greed, wave])
  expect(matches('blood-armor')).toEqual([greed])
  expect(matches('rebound')).toEqual(['skill_xuezhiwaiyi'])
})

it('wards both defensive boosts only once and reflects the broken shield on the next turn after restore', async () => {
  const factory = setup([guard, focus], { ward: [guard], rebound: [guard] }, [focus, wave])
  await play(factory, async host => {
    const first = await turn(host, guard)
    const points = Math.floor(first.owner.maxHp * 0.08)
    expect(first.shield('ward')).toBe(points)
    const snapshot = await host.createRuntimeSnapshot()
    const uninterrupted = await turn(host, focus, wave)
    await host.cleanup()
    const other = factory()
    try {
      await other.restoreRuntimeSnapshot(snapshot)
      await other.ready()
      for (const second of [uninterrupted, await turn(other, focus, wave)]) {
        expect(second.shield('ward')).toBeUndefined()
        expect(second.owner.currentHp).toBeLessThan(first.owner.currentHp)
        expect(first.enemy.currentHp - second.enemy.currentHp).toBe(Math.floor(points / 2))
      }
    } finally {
      await other.cleanup()
    }
  })
})
it('refreshes the larger shield without summing it and never rebounds on expiry', async () => {
  await play(setup([guard, focus], { ward: [guard], rebound: [guard] }), async host => {
    const first = await turn(host, guard)
    const second = await turn(host, guard)
    expect(second.shield('ward')).toBe(first.shield('ward'))
    const end = await turn(host, focus)
    expect(end.shield('ward')).toBeUndefined()
    expect(end.enemy.currentHp).toBe(first.enemy.currentHp)
  })
})
it('only turns committed overheal into a capped shield', async () => {
  for (const blocked of [false, true]) {
    await play(setup([heal], { overflow: [heal] }, [focus], { blocked }), async host => {
      const first = await turn(host, heal)
      expect(first.shield('overflow')).toBe(blocked ? undefined : Math.floor(first.owner.maxHp * 0.15))
    })
  }
})
it('pays actual health before armor and respects the 30 HP threshold on greed', async () => {
  for (const [move, hp] of [
    [blood, undefined],
    [greed, 95],
    [greed, 30],
  ] as const) {
    await play(setup([move], { 'blood-armor': [move] }, [focus], { hp }), async host => {
      const before = await state(host)
      const after = await turn(host, move)
      const paid = before.owner.currentHp - after.owner.currentHp
      expect(paid).toBe(move === blood ? Math.floor(before.owner.maxHp / 6) : hp === 30 ? 0 : 30)
      expect(after.shield('blood-armor')).toBe(paid || undefined)
    })
  }
})
it('reduces only the next heal after a committed weakening', async () => {
  await play(setup([splash, focus], { cautery: [splash] }, [focus, heal], { enemyHp: 55 }), async host => {
    const first = await turn(host, splash)
    expect(first.enemy.marks.some(m => m.baseId === 'expedition/wound')).toBe(true)
    const second = await turn(host, focus, heal)
    expect(second.enemy.currentHp - first.enemy.currentHp).toBe(Math.floor(first.enemy.maxHp / 8))
    expect(second.enemy.marks.some(m => m.baseId === 'expedition/wound')).toBe(false)
    const third = await turn(host, focus, heal)
    expect(third.enemy.currentHp - second.enemy.currentHp).toBe(Math.floor(third.enemy.maxHp / 4))
  })
})
it('checks rage before payment, counts real direct loss and only heals once per battle', async () => {
  for (const enemyRage of [65, 100]) {
    await play(setup([wave], { siphon: [wave] }, [focus], { enemyRage, hp: 65 }), async host => {
      const before = await state(host)
      const first = await turn(host, wave)
      const loss = before.enemy.currentHp - first.enemy.currentHp
      expect(loss).toBeGreaterThan(0)
      expect(first.owner.currentHp - before.owner.currentHp).toBe(
        enemyRage === 65 ? 0 : Math.floor(Math.min(loss / 4, first.owner.maxHp / 10)),
      )
      if (enemyRage > 65) {
        const next = await turn(host, wave)
        expect(next.owner.currentHp).toBe(first.owner.currentHp)
      }
    })
  }
})
it('does not reward an attempted stage change stopped by the native immunity marks', async () => {
  await play(setup([guard, splash], { ward: [guard], cautery: [splash] }, [focus], { immune: true }), async host => {
    const first = await turn(host, guard)
    expect(first.shield('ward')).toBeUndefined()
    const next = await turn(host, splash)
    expect(next.enemy.marks.some(m => m.baseId === 'expedition/wound')).toBe(false)
  })
})
it('uses the initial native shield value across partial payments and retaliates only once', async () => {
  const armor = 'skill_xuezhiwaiyi'
  await play(setup([armor, focus], { rebound: [armor] }, [focus, slap, wave], { foeLevel: 97 }), async host => {
    const start = await turn(host, armor)
    expect(start.owner.marks.find(m => m.baseId === 'mark_xuezhiwaiyi')?.stack).toBe(100)
    const partial = await turn(host, focus, slap)
    const left = partial.owner.marks.find(m => m.baseId === 'mark_xuezhiwaiyi')?.stack
    expect(left).toBeGreaterThan(0)
    expect(left).toBeLessThan(100)
    expect(partial.enemy.currentHp).toBe(start.enemy.currentHp)
    const broken = await turn(host, focus, wave)
    expect(broken.owner.marks.some(m => m.baseId === 'mark_xuezhiwaiyi')).toBe(false)
    expect(start.enemy.currentHp - broken.enemy.currentHp).toBe(50)
  })
})
it('leaves siphon unused at full health, then heals on the first real loss', async () => {
  await play(setup([wave, blood], { siphon: [wave] }, [focus], { enemyRage: 100, rage: 15 }), async host => {
    const first = await turn(host, wave)
    expect(first.owner.currentHp).toBe(first.owner.maxHp)
    const afterPayment = await turn(host, blood)
    expect(afterPayment.rage).toBeLessThan(afterPayment.opponentRage)
    const revived = await turn(host, wave)
    expect(revived.owner.currentHp).toBeGreaterThan(afterPayment.owner.currentHp)
  })
})

it('halves the amplified heal rather than subtracting 50 points of base healing', async () => {
  await play(
    setup([splash, focus], { cautery: [splash] }, [focus, heal], { enemyHp: 55, amplify: true }),
    async host => {
      const first = await turn(host, splash)
      const second = await turn(host, focus, heal)
      expect(second.enemy.currentHp - first.enemy.currentHp).toBe(Math.floor((first.enemy.maxHp * 3) / 20))
    },
  )
})

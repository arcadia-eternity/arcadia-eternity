import assert from 'node:assert/strict'
import { BattleMessageType, Gender, individualValueSpread } from '@arcadia-eternity/const'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import { createMember, type ExpeditionContent } from '../packages/expedition/src'
import { identity } from '../packages/expedition/src/run/party'
import { phantom } from '../packages/expedition/src/standard/expeditions'

const ns = 'expedition-phantom:'
const skill = (key: string) => ns + 'skill_' + key
const hook = ns + 'mark_yinggou'
export async function verifyPhantom(host: SandboxContent, content: ExpeditionContent) {
  const species = content.index.getSpecies(phantom)
  assert.equal(species.num, 2561)
  assert.equal(species.learnable_skills.length, 17)
  assert.deepEqual(
    species.learnable_skills.filter(s => s.hidden).map(s => s.skill_id),
    ['shenanqixing', 'juewanglongzhao', 'shenjingshuaijie', 'shenying'].map(skill),
  )
  const make = (name: string, species: string, skills: string[]) => {
    const {
      hp: _hp,
      gems: _gems,
      ...fields
    } = createMember(content, name, {
      name,
      species,
      skills,
      level: 100,
      nature: 'Hardy',
      ivs: individualValueSpread(31),
    })
    return fields
  }
  const a = identity('ph1'),
    b = identity('ph2')
  const foe = make('xiuluosi', 'pet_xiuluosi', ['skill_qili', 'skill_lizhua', 'skill_jiasu'])
  const partner = make('dilan', 'pet_dilan', ['skill_paida'])
  async function setup(moves: string[], count = 0, ratio = 1) {
    const pet = { ...make('phantom', phantom, moves.map(skill)), emblem: ns + 'mark_emblem_miying' }
    assert.equal(pet.gender, Gender.NoGender)
    const battle = createHostBattle(host.content, {
      players: [
        { id: a, name: 'A', team: [pet] },
        { id: b, name: 'B', team: [foe, partner] },
      ],
      options: {
        rngSeed: 'phantom',
        timerConfig: { enabled: false },
        opening: {
          players: { [a]: { rage: 100 }, [b]: { rage: 100 } },
          pets: { [pet.id]: { hp: { ratio }, marks: count ? [{ baseId: hook, stack: count }] : [] } },
        },
      },
    })
    const system = new LocalBattleSystem(battle, host.content)
    const self = battle.playerA.activePet
    const target = battle.playerB.activePet
    await system.ready()
    await system.waitForPendingDecision()
    const hooks = () => self.marks.find(m => m.baseId === hook && m.isActive)?.stack ?? 0
    async function play(key: string, other = 'qili') {
      const { selections } = await system.waitForPendingDecision()
      const hits: number[] = []
      const off = system.BattleEvent(e => {
        if (e.type === BattleMessageType.SkillUseEnd && e.data.user === self.id) hits.push(e.data.landedHitCount ?? 0)
      })
      try {
        const move = selections[0].find(
          o => o.type === 'use-skill' && self.skills.some(s => s.baseId === skill(key) && s.id === o.skill),
        )
        const counter = selections[1].find(
          o => o.type === 'use-skill' && target.skills.some(s => s.baseId === 'skill_' + other && s.id === o.skill),
        )
        assert(move, key)
        assert(counter, other)
        await system.submitAction(move)
        await system.submitAction(counter)
        await system.waitForPendingDecision()
        return hits
      } finally {
        off()
      }
    }
    return { self, target, system, hooks, play, battle }
  }
  async function fallDamage(weight: number) {
    const p = await setup(['yunluo'])
    const damage: number[] = []
    const off = p.system.BattleEvent(e => {
      if (e.type === BattleMessageType.Damage && e.data.target === p.target.id) damage.push(e.data.damage)
    })
    try {
      p.target.attributeSystem.updateBaseValue('weight', weight)
      assert.equal(p.target.stat.weight, weight)
      assert(p.hooks() < 7)
      await p.play('yunluo')
      assert.equal(damage.length, 1)
      return damage[0]
    } finally {
      off()
      await p.system.cleanup()
    }
  }
  host.beginSession()
  try {
    assert.equal((await fallDamage(91.25)) - (await fallDamage(40.75)), 51, '陨落 should add floored current weight')
    for (const move of species.learnable_skills) {
      const key = move.skill_id.slice((ns + 'skill_').length)
      const p = await setup([key], 9, 0.45)
      try {
        const hits = await p.play(key)
        assert.equal(hits.length, 1, key + ' did not resolve')
      } finally {
        await p.system.cleanup()
      }
    }
    const p = await setup(['gouhunlueduo', 'xiezonghuyou', 'liuzhu'], 0, 0.45)
    try {
      assert(p.self.marks.some(m => m.baseId === ns + 'mark_jianlingyu'))
      assert(p.self.marks.some(m => m.baseId === ns + 'mark_dark_guard'))
      await p.play('gouhunlueduo', 'lizhua')
      const hooks = p.hooks()
      assert(hooks >= 4 && hooks <= 6, 'hooks ' + hooks)
      await p.play('xiezonghuyou', 'jiasu')
      assert.equal(p.hooks(), Math.max(0, hooks - 5))
      assert(p.target.marks.some(m => m.baseId === ns + 'mark_juewang'))
      const attack = p.target.actualStat.atk
      await p.play('liuzhu', 'qili')
      assert(p.target.actualStat.atk < attack, 'Despair should invert the next physical attack boost')
      assert(
        p.target.marks.some(m => m.baseId === 'stat_stage_atk_down'),
        'Missing inverted attack stage',
      )
    } finally {
      await p.system.cleanup()
    }
    const ordinary = await setup(['anyingzhuizong', 'jingxianghongmo'], 6)
    try {
      await ordinary.play('anyingzhuizong')
      await ordinary.play('jingxianghongmo')
      assert.equal(ordinary.hooks(), 2)
      assert(!ordinary.target.marks.some(m => m.baseId === ns + 'mark_anyingzhuizong'))
      assert.equal(ordinary.self.marks.find(m => m.baseId === ns + 'mark_anyingzhuizong')?.stack, 6)
    } finally {
      await ordinary.system.cleanup()
    }
    const multi = await setup(['shenanqixing'], 9)
    try {
      assert.deepEqual(await multi.play('shenanqixing'), [7])
      assert.equal(multi.hooks(), 2)
    } finally {
      await multi.system.cleanup()
    }
  } finally {
    host.endSession()
  }
  console.log('Verified phantom 2561')
}

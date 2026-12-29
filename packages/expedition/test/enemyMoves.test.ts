import { expect, it } from 'vitest'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { enemyMoves } from '../src/standard/enemyMoves'
import { describeMove, marksReady, requiredMarks } from '../src/standard/moveRequirements'
import { index } from './base'

function build(moves: string[], species = 'pet_qingfeng', hidden?: string) {
  return enemyMoves(
    index,
    { id: 'test', kind: 'wild', location: 'test', region: 'bug', level: 45, roster: [species] },
    species,
    0,
    moves,
    new GameRng('test'),
    hidden,
  )
}
it('drops a dead heal but keeps independently useful damage and boosts without bee marks', () => {
  const moves = build(['skill_chongding', 'skill_judafengci', 'skill_qunfengjijie', 'skill_fengwenfushi'])
  expect(moves).not.toContain('skill_fengwenfushi')
  expect(moves).toContain('skill_judafengci')
  expect(moves).toContain('skill_qunfengjijie')
})
it('accepts the equipped split ability and waits for three sand clones', () => {
  const pool = ['skill_chongding', 'skill_shafulao']
  expect(build(pool)).not.toContain('skill_shafulao')
  expect(build(pool, 'pet_lubohali')).toContain('skill_shafulao')
  const move = index.getSkill('skill_shafulao')
  const groups = requiredMarks(describeMove(move))
  expect(marksReady(groups, () => 2)).toBe(false)
  expect(marksReady(groups, () => 3)).toBe(true)
})
it('requires one heart source per side and accepts timed substitutes', () => {
  const pool = ['skill_chongding', 'skill_taohongyinji', 'skill_hongxinlianjie']
  expect(build(pool)).not.toContain('skill_hongxinlianjie')
  expect(build([...pool, 'skill_xuehongyinji'])).toContain('skill_hongxinlianjie')
})
it('requires both stages of the needle chain and never overflows the slots', () => {
  const pool = ['skill_chongding', 'skill_maidijinzhen', 'skill_jinzhenfenmo']
  expect(build(pool)).not.toContain('skill_jinzhenfenmo')
  const complete = [...pool, 'skill_maimaijinzhen']
  expect(build(complete)).toContain('skill_jinzhenfenmo')
  const tight = build([...complete, 'skill_qingfengzhichu'], 'pet_qingfeng', 'skill_miaozhun')
  expect(tight.length).toBeLessThanOrEqual(4)
  expect(tight).toContain('skill_miaozhun')
  expect(tight).toContain('skill_qingfengzhichu')
  expect(tight).not.toContain('skill_jinzhenfenmo')
})

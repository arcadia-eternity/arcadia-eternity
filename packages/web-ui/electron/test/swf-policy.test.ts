import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validCommand, validEvent, validBounds, rateGate } from '../swf-policy.ts'
const envelope = { v: 1, instance: 'pet-1', task: 1, seq: 1 }
test('bounded cosmetic protocol rejects arbitrary methods, URLs and malformed allocations', () => {
  for (const type of ['fetch', 'invoke', 'install', 'getCredentials'])
    assert.equal(validCommand({ ...envelope, type, url: 'https://example.org' }), false)
  assert.equal(validCommand({ ...envelope, type: 'play', state: '物理攻击' }), true)
  assert.equal(validCommand({ ...envelope, type: 'play', state: 'execute' }), false)
  const effect = new Uint8Array([0x46, 0x57, 0x53, 10, 8, 0, 0, 0]).buffer
  const loadTimeline = (timeline: unknown) =>
    validCommand({ ...envelope, type: 'load', bytes: { container: effect, movie: effect, timeline } })
  for (const placement of [undefined, 'team', 'asset', { x: 466.67, y: 450, scale: 1.04167 }])
    assert.equal(loadTimeline(placement), true)
  for (const invalid of ['unknown', { x: Infinity, y: 450, scale: 1 }, { x: 0, y: 0, scale: 0 }])
    assert.equal(loadTimeline(invalid), false)
  assert.equal(validCommand({ ...envelope, type: 'play', state: '物理攻击', effect }), true)
  for (const bad of ['https://example.org/fx.swf', new ArrayBuffer(8), new Uint8Array(8)])
    assert.equal(validCommand({ ...envelope, type: 'play', state: '物理攻击', effect: bad }), false)
  assert.equal(
    validCommand({
      ...envelope,
      type: 'load',
      bytes: { container: new ArrayBuffer(8), movie: new ArrayBuffer(8) },
      runtime: { 'evil.js': new ArrayBuffer(1) },
    }),
    false,
  )
  assert.equal(validEvent({ ...envelope, type: 'hit', state: '物理攻击', duration: Infinity }), false)
  assert.equal(validEvent({ ...envelope, type: 'error', message: 'a'.repeat(241) }), false)
  assert.equal(validBounds({ x: 0, y: 0, width: Infinity, height: 1, visible: true }), false)
  assert.equal(validBounds({ x: 0, y: 0, width: 100, height: 100, visible: true }), true)
  for (const [width, height] of [
    [0, 20],
    [2049, 10],
    [2048, 2048],
    [Infinity, 20],
  ])
    assert.equal(validBounds({ width, height }), false)
  assert.equal(validBounds({ width: 1600, height: 900 }), true)
})
test('callback quotas recover only after an elapsed window', () => {
  let now = 0
  const gate = rateGate(2, () => now)
  assert.equal(gate(), true)
  assert.equal(gate(), true)
  assert.equal(gate(), false)
  now = 1000
  assert.equal(gate(), true)
})

test('only accepts supported SWF resolution overrides', () => {
  for (const ratio of [0, 0.75, 1, 1.5]) assert.equal(validCommand({ ...envelope, type: 'resolution', ratio }), true)
  for (const ratio of [undefined, -1, 100, '1', Infinity])
    assert.equal(validCommand({ ...envelope, type: 'resolution', ratio }), false)
})

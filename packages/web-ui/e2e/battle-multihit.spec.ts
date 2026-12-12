import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('mixed strikes play one sound and stagger damage, while a fully missed recast stays silent', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true', { timeout: 75_000 })

  const playback = await page.evaluateHandle(async () => {
    const modulePath = '/src/stores/battle.ts'
    const { useBattleStore } = await import(modulePath)
    const store = useBattleStore()
    const [attacker, defender] = store.battleState.players
    const user = attacker.activePet
    const target = defender.activePet
    const pet = store.getPetById(target)
    const skill = 'combo'
    const feedback: { kind: string; time: number }[] = []
    const play = HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play = function () {
      feedback.push({ kind: 'sound', time: performance.now() })
      return play.call(this)
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          const kind = node instanceof HTMLElement && node.dataset.battleEffect
          if (kind && ['skill-wave', 'damage', 'miss', 'impact'].includes(kind)) {
            feedback.push({ kind, time: performance.now() })
          }
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    let sequenceId = store.lastProcessedSequenceId
    const send = (type: string, data: object) => store.handleBattleMessage({ type, data, sequenceId: ++sequenceId })
    const cast = async (landedHitCount: number) => {
      await send('SKILL_USE', { user, skill, baseSkill: 'skill_fenlitupo', target: 'opponent', rage: 0 })
      await send('SKILL_MISS', { user, target, skill, reason: 'accuracy', strike: 1 })
      for (let index = 0; index < landedHitCount; index++) {
        await send('DAMAGE', {
          target,
          source: skill,
          damageType: 'Physical',
          damage: 10,
          isCrit: index === 1,
          effectiveness: 1,
          maxHp: pet.maxHp,
          currentHp: pet.currentHp - (index + 1) * 10,
        })
      }
      await send('SKILL_MISS', { user, target, skill, reason: 'accuracy', strike: landedHitCount + 2 })
      await send('SKILL_USE_END', { user, landedHitCount })
    }
    await cast(3)
    await cast(0)
    return { feedback, finished: () => store.lastProcessedSequenceId >= sequenceId }
  })
  await page.waitForFunction(playback => playback.finished(), playback)
  const events = await playback.evaluate(result => result.feedback)
  expect(events.filter(event => event.kind === 'sound')).toHaveLength(1)
  const kinds = events.map(event => event.kind)
  expect(kinds.indexOf('sound')).toBeGreaterThan(kinds.indexOf('skill-wave'))
  expect(kinds.indexOf('sound')).toBeLessThan(kinds.lastIndexOf('skill-wave'))
  expect(events.filter(event => event.kind !== 'sound').map(event => event.kind)).toEqual([
    'skill-wave',
    'miss',
    'damage',
    'impact',
    'damage',
    'damage',
    'miss',
    'skill-wave',
    'miss',
    'miss',
  ])
  const hits = events.filter(event => event.kind === 'damage')
  expect(hits[2].time - hits[0].time).toBeGreaterThan(150)
})

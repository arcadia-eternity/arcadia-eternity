import { expect, test } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

test('a mark ticking after a knockout does not play another absorb reaction', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true', { timeout: 75_000 })

  const playback = await page.evaluateHandle(async () => {
    const modulePath = '/src/stores/battle.ts'
    const { useBattleStore } = await import(modulePath)
    const store = useBattleStore()
    const player = store.battleState.players[0]
    const target = player.activePet
    const pet = store.getPetById(target)
    const effects: string[] = []
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          const kind = node instanceof HTMLElement && node.dataset.battleEffect
          if (kind === 'damage' || kind === 'absorb') effects.push(kind)
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    const source = 'mark-damage'
    const damage = { target, source, damageType: 'Effect', isCrit: false, effectiveness: 1, maxHp: pet.maxHp }
    let sequenceId = store.lastProcessedSequenceId
    const messages = [
      { type: 'DAMAGE', data: { ...damage, damage: 0, currentHp: pet.currentHp } },
      {
        type: 'DAMAGE',
        data: { ...damage, damage: pet.currentHp, currentHp: 0 },
        stateDelta: { players: { 0: { team: { [player.team.indexOf(pet)]: { currentHp: [pet.currentHp, 0] } } } } },
      },
      { type: 'DAMAGE_FAIL', data: { target, source, reason: 'target-defeated' } },
      { type: 'DAMAGE', data: { ...damage, damage: 0, currentHp: 0 } },
    ]
    for (const message of messages) await store.handleBattleMessage({ ...message, sequenceId: ++sequenceId })
    return { effects, finished: () => store.lastProcessedSequenceId >= sequenceId }
  })
  await page.waitForFunction(playback => playback.finished(), playback)
  expect(await playback.evaluate(result => result.effects)).toEqual(['absorb', 'damage'])
})

import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'

async function setMarkCount(page: Page, count: number) {
  await page.evaluate(async count => {
    const modulePath = '/src/stores/battle.ts'
    const { useBattleStore } = await import(/* @vite-ignore */ modulePath)
    const store = useBattleStore()
    for (const player of store.battleState.players) {
      for (const { id } of player.fieldPets ?? player.activePets ?? [{ id: player.activePet }]) {
        const pet = store.getPetById(id)
        const shield = player.activePets && player.id !== store.currentPlayer.id
        if (shield) pet.elements = ['Water', 'Fire']
        pet.marks = Array.from({ length: count }, (_, index) => ({
          id: `layout-${id}-${index}`,
          baseId: 'mark_shaoshang',
          stack: shield && !index ? 125 : index + 1,
          isActive: true,
          duration: 3,
          config: { stackable: true, maxStacks: 999, isShield: shield && !index },
        }))
      }
    }
  }, count)
}

test('marks fill six slots per row in mirrored order and keep that capacity after resize', async ({ page }) => {
  test.setTimeout(60000)
  await page.addInitScript(() => localStorage.setItem('gameSetting.battleRenderer', '"image"'))
  await page.route(/seer2-resource\.yuuinih\.com\/png\//, route =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6G9sAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  )
  await page.goto('/local-battle')
  await page.getByRole('button', { name: '开始本地对战', exact: true }).click()
  await page.waitForURL(/\/battle\?dev=true/)
  await expect(page.getByTestId('battle-loading-overlay')).toHaveCount(0, { timeout: 30000 })

  for (const count of [5, 6, 7, 12, 13, 40]) {
    await setMarkCount(page, count)
    for (const side of ['left', 'right']) {
      const status = page.locator(`[data-battle-status="${side}"]`)
      const marks = status.locator('.battle-status__marks')
      await expect(marks.locator(':scope > [data-tooltip-parent]')).toHaveCount(count > 12 ? 11 : count)
      await expect(marks.locator('summary')).toHaveCount(count > 12 ? 1 : 0)
      const layout = await marks.evaluate(el => {
        const icons = [...el.querySelectorAll<HTMLElement>(':scope > [data-tooltip-parent]')]
        return {
          columns: icons.slice(0, 6).map(icon => icon.offsetLeft),
          rows: [...new Set(icons.map(icon => icon.offsetTop))],
        }
      })
      expect(layout.columns).toEqual(
        Array.from({ length: Math.min(6, count) }, (_, i) => 32 * (side === 'left' ? i : 5 - i)),
      )
      expect(layout.rows).toEqual(count > 6 ? [0, 34] : [0])
      if (count > 12) {
        await expect(marks.locator('details .battle-mark__trigger')).toHaveCount(0)
        await marks.locator('summary').click()
        await expect(marks.locator('details > div > [data-tooltip-parent]')).toHaveCount(count - 11)
        await expect(marks.locator('details > div')).toBeVisible()
        await marks.locator('summary').click()
      }
    }
  }

  await page.setViewportSize({ width: 900, height: 600 })
  for (const side of ['left', 'right']) {
    const marks = page.locator(`[data-battle-status="${side}"] .battle-status__marks`)
    await expect(marks.locator(':scope > [data-tooltip-parent]')).toHaveCount(11)
    await expect(marks.locator('summary')).toHaveText('+29')
  }
})

test.describe('doubles', () => {
  test.use({ hasTouch: true })

  test('dense marks stay in two mirrored rows and open on demand for each fighter', async ({ page }) => {
    test.setTimeout(90_000)
    await prepareLocalBattle(page, 0, { schemaVersion: 2, mechanics: { format: 'doubles' } })
    await page.goto('/local-battle?autoStart=1')
    await expect(page.getByTestId('battle-actions-ready')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await setMarkCount(page, 40)
    const detail = page.locator('[role="tooltip"]:not([inert])')
    for (const viewport of [
      { width: 1440, height: 850 },
      { width: 320, height: 568 },
    ]) {
      const portrait = viewport.width < viewport.height
      await page.setViewportSize(viewport)
      await expect(page.locator('.battle-shell')).toHaveClass(portrait ? /battle-portrait/ : /^(?!.*battle-portrait)/)
      for (const side of ['left', 'right']) {
        const hud = page.locator('.doubles-status.' + side)
        for (const index of [0, 1]) {
          const fighter = hud.locator('.fighter').nth(index)
          const marks = fighter.locator('.battle-status__marks')
          const columns = (index ? 4 : 6) - Number(portrait)
          const visible = columns * 2 - 1 - (side === 'right' ? 2 : 0)
          await expect(marks.locator('.battle-mark__trigger')).toHaveCount(visible)
          const more = marks.locator('summary')
          await expect(more).toHaveText('+' + (40 - visible))
          if (side === 'right') await expect(marks.locator('.shield')).toHaveText('盾 125')
          const layout = await marks.evaluate(el => {
            const cells = [...el.children] as HTMLElement[]
            const bounds = el.getBoundingClientRect()
            const element = el.parentElement!.querySelector('.element')!.getBoundingClientRect()
            return {
              rows: new Set(cells.filter(cell => !cell.matches('.shield')).map(cell => cell.offsetTop)).size,
              reversed: cells[0].offsetLeft > cells[1].offsetLeft,
              gap: parseFloat(getComputedStyle(el).columnGap),
              fits: el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
              clear: element.right <= bounds.left || element.left >= bounds.right,
            }
          })
          expect(layout).toMatchObject({ rows: 2, reversed: side === 'right', fits: true, clear: true })
          expect(layout.gap).toBeLessThanOrEqual(2)
          await more.tap()
          const panel = marks.locator('details > div')
          await expect(panel.locator('.battle-mark__trigger')).toHaveCount(40 - visible)
          expect(
            await panel.evaluate(el => {
              const rect = el.getBoundingClientRect()
              const stage = el.closest('.battle-stage')!.getBoundingClientRect()
              const coversMarks = [...el.closest('.battle-hud')!.querySelectorAll('.battle-status__marks')].some(
                bar => {
                  const blocked = bar.getBoundingClientRect()
                  return (
                    rect.top < blocked.bottom &&
                    rect.bottom > blocked.top &&
                    rect.left < blocked.right &&
                    rect.right > blocked.left
                  )
                },
              )
              return (
                !coversMarks &&
                rect.left >= stage.left &&
                rect.right <= stage.right &&
                rect.top >= stage.top &&
                rect.bottom <= stage.bottom
              )
            }),
          ).toBe(true)
          const last = panel.locator('.battle-mark__trigger').last()
          await expect(last).toHaveText('40')
          await last.tap()
          await expect(detail).toContainText('烧伤')
          if (!portrait) {
            const panelBox = (await panel.boundingBox())!
            expect((await detail.boundingBox())!.y).toBeGreaterThan(panelBox.y + panelBox.height)
          }
          const portraitButton = fighter.getByRole('button', { name: / 属性$/ })
          await portraitButton.tap()
          await expect(panel).toHaveCount(0)
          await expect(detail).toContainText((await portraitButton.getAttribute('aria-label'))!)
        }
      }
    }

    await setMarkCount(page, 64)
    const marks = page.locator('.doubles-status.right .partner .battle-status__marks')
    await marks.locator('summary').tap()
    await marks.getByRole('button', { name: '下一页印记' }).tap()
    await marks.getByRole('button', { name: '下一页印记' }).tap()
    await expect(marks.locator('details .battle-mark__trigger')).toHaveText(['64'])
    await marks.locator('summary').press('Escape')
    await expect(marks.locator('details .battle-mark__trigger')).toHaveCount(0)
    await marks.locator('summary').press('Enter')
    await expect(marks.locator('details .battle-mark__trigger')).toHaveCount(30)
    await setMarkCount(page, 4)
    await expect(marks.locator('.battle-mark__trigger')).toHaveCount(4)
    await expect(marks.locator('summary')).toHaveCount(0)
  })
})

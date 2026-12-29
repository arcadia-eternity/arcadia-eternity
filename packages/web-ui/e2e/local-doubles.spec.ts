import { expect, test, type Page } from 'playwright/test'
import { prepareLocalBattle } from './helpers/local-battle-fixture'
import { individualValueSpread, Nature } from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { getDefaultTeam } from '../src/services/defaultTeam'

async function seedPersonalTeams(page: Page) {
  const member = (name: string, species: string, skills: string[]) => ({
    id: nanoid(),
    name,
    species,
    skills,
    level: 100,
    nature: Nature.Jolly,
    ivs: individualValueSpread(31),
    ivMax: individualValueSpread(31),
    evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
  })
  const team = () => [
    member('卡特罗', 'pet_kateluo', ['skill_boudou', 'skill_shensu', 'skill_wuzhezhixin', 'skill_qiangxi']),
    member('卡罗特', 'pet_kaluote', ['skill_boudou', 'skill_shensu', 'skill_renzhezhixin', 'skill_shenpan']),
    ...getDefaultTeam().pets,
    member('水墨飞马', 'pet_shuimofeima', ['skill_chongfeng', 'skill_shuipao', 'skill_niliu', 'skill_xueruoshuipao']),
  ]
  const teams = [
    { name: '甲队', ruleSetId: 'casual_standard_ruleset', pets: team() },
    { name: '乙队', ruleSetId: 'casual_standard_ruleset', pets: team().reverse() },
  ]
  await page.addInitScript(teams => {
    if (window === window.top && !localStorage.getItem('petStorage')) {
      localStorage.setItem(
        'petStorage',
        JSON.stringify({ storage: [], teams, currentTeamIndex: 0, lastMatchingConfig: null }),
      )
    }
  }, teams)
}

const doublesRules = { schemaVersion: 2, mechanics: { format: 'doubles' } } as const

test('official environments stay singles even with an old doubles link', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page)
  for (const id of ['builtin-server', 'training-120', 'random-battle']) {
    await page.goto('/local-battle?environment=' + id + '&format=doubles')
    await expect(page.getByRole('button', { name: '开始本地对战' })).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByRole('radio', { name: '双打' })).toHaveCount(0)
  }
})

test('a doubles environment overrides the launcher and starts with personal teams', async ({ page }) => {
  test.setTimeout(90_000)
  await prepareLocalBattle(page, 0, doublesRules)
  await page.goto('/local-battle?format=singles')
  await expect(page.getByRole('combobox', { name: '玩家1队伍' })).toBeVisible()
  await page.getByRole('button', { name: '开始双打' }).click()
  await expect(page.locator('.doubles-status .fighter')).toHaveCount(4, { timeout: 30_000 })
})

test('local doubles offers each actor once, reserves distinct switches and keeps both HUDs visible', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await seedPersonalTeams(page)
  await prepareLocalBattle(page, 0, doublesRules)
  await page.goto('/local-battle')
  await expect(page.getByText('甲队 · 6 只', { exact: true }).filter({ visible: true })).toBeVisible()
  await page.getByPlaceholder('留空使用随机种子').fill('201')
  await page.getByRole('button', { name: '开始双打' }).click()
  const acting = page.locator('.doubles-status.left [aria-current="true"]')
  const skill = page.getByRole('button', { name: /^搏斗 ·/ })
  await expect(skill).toBeEnabled({ timeout: 30000 })
  await expect(page.locator('.double-sprite')).toHaveCount(4)
  await expect(page.locator('.doubles-status .fighter')).toHaveCount(4)
  const expectFieldOrder = async () => {
    for (const side of ['left', 'right']) {
      const hud = page.locator('.doubles-status.' + side + ' .fighter')
      const field = page.locator('.double-sprite.' + side)
      const mirrored = await hud.locator('.portrait').evaluateAll(icons =>
        icons.map(icon => {
          let direction = 1
          for (let node: Element | null = icon; node && !node.matches('.battle-stage'); node = node.parentElement) {
            const { transform } = getComputedStyle(node)
            if (transform !== 'none') direction *= new DOMMatrixReadOnly(transform).a
          }
          return direction < 0
        }),
      )
      expect(mirrored).toEqual([side === 'right', side === 'right'])
      await expect
        .poll(() =>
          field.evaluateAll(sprites => {
            const bounds = (rear: boolean) =>
              sprites
                .find(sprite => sprite.classList.contains('rear') === rear)
                ?.querySelector('[data-testid="pet-static-fallback"]')
                ?.getBoundingClientRect()
            const main = bounds(false)
            const sub = bounds(true)
            if (!main || !sub || !main.width) return false
            return main.bottom > sub.bottom && Math.abs(sub.width / main.width - 0.55) < 0.001
          }),
        )
        .toBe(true)
      const bars = await hud.evaluateAll(items =>
        items
          .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
          .map(item => item.getAttribute('data-fighter')),
      )
      const pets = await field.evaluateAll(items =>
        items
          .map(item => ({
            name: item.getAttribute('data-pet'),
            rect: item.querySelector('[data-testid="pet-static-fallback"]')!.getBoundingClientRect(),
          }))
          .sort((a, b) => a.rect.x + a.rect.width / 2 - b.rect.x - b.rect.width / 2)
          .map(item => item.name),
      )
      expect(pets).toEqual(bars)
    }
  }
  for (const dimensions of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 573, height: 799 },
    { width: 1440, height: 850 },
  ]) {
    const portrait = dimensions.height > dimensions.width
    await page.setViewportSize(dimensions)
    await expect(page.locator('.battle-shell')).toHaveClass(portrait ? /battle-portrait/ : /^(?!.*battle-portrait)/)
    // IntersectionObserver rounds subpixel SVG sizes. Compare all edges with the actual stage.
    await expect
      .poll(() =>
        page.locator('.battle-stage').evaluate(stage => {
          const area = stage.getBoundingClientRect()
          return [...stage.querySelectorAll<HTMLImageElement>('.doubles-status .hp, .doubles-status .rage')].filter(
            img => {
              const rect = img.getBoundingClientRect()
              return (
                img.naturalWidth > 0 &&
                rect.width > 0 &&
                rect.height > 0 &&
                rect.left >= area.left &&
                rect.right <= area.right &&
                rect.top >= area.top &&
                rect.bottom <= area.bottom
              )
            },
          ).length
        }),
      )
      .toBe(8)
    await expectFieldOrder()
    if (portrait) {
      const summary = await page.locator('.battle-summary').evaluate(el => el.getBoundingClientRect())
      const actor = page.locator('.battle-actor')
      await expect(actor).toHaveText('行动 · 卡特罗')
      const label = await actor.evaluate(el => el.getBoundingClientRect())
      expect(label.left).toBeGreaterThan(summary.right)
      expect(label.top).toBeGreaterThanOrEqual(summary.top)
      expect(label.bottom).toBeLessThanOrEqual(summary.bottom)
      const stage = await page.locator('.battle-stage').evaluate(el => el.getBoundingClientRect())
      const panels = await page.locator('.doubles-status').evaluateAll(groups =>
        groups.map(group => {
          const main = group.querySelector('.fighter:not(.partner) .art')!.getBoundingClientRect()
          const partner = group.querySelector('.fighter.partner .art')!.getBoundingClientRect()
          const hpBelowRage = [...group.querySelectorAll('.fighter')].map(
            fighter =>
              fighter.querySelector('.hp')!.getBoundingClientRect().top >
              fighter.querySelector('.rage')!.getBoundingClientRect().top,
          )
          return { main, partner, hpBelowRage }
        }),
      )
      for (const { main, partner } of panels) {
        expect(main.width).toBeGreaterThan(partner.width)
        expect(main.height).toBeGreaterThan(partner.height)
        const [left, right] = main.left < partner.left ? [main, partner] : [partner, main]
        expect(left.right).toBeLessThanOrEqual(right.left)
        // Only the two edge insets and the inter-panel gap should remain unused.
        expect(main.width + partner.width).toBeGreaterThan(stage.width * 0.96)
        expect(left.left).toBeGreaterThanOrEqual(stage.left)
        expect(right.right).toBeLessThanOrEqual(stage.right)
      }
      const [own, opponent] = panels
      expect(own.hpBelowRage).toEqual([true, true])
      expect(opponent.hpBelowRage).toEqual([false, false])
      const sprites = await page
        .locator('.double-sprite [data-testid="pet-static-fallback"]')
        .evaluateAll(items => items.map(item => item.getBoundingClientRect()))
      expect(sprites).toHaveLength(4)
      for (const sprite of sprites) {
        expect(sprite.top).toBeGreaterThanOrEqual(opponent.main.bottom)
        expect(sprite.bottom).toBeLessThanOrEqual(own.main.top)
      }
    }
  }
  await expect(acting).toHaveAttribute('data-fighter', '卡特罗')
  await expect(page.locator('.double-sprite.acting')).toHaveAttribute('data-pet', '卡特罗')
  await skill.click()
  await expect(acting).toHaveAttribute('data-fighter', '卡罗特')
  await expect(page.locator('.double-sprite.rear.acting')).toHaveAttribute('data-pet', '卡罗特')
  await expect(page.getByRole('button', { name: /^审判 ·/ })).toBeEnabled()
  await skill.click()
  await expect(acting).toHaveCount(1, { timeout: 30000 })
  await expectFieldOrder()
  const switchTab = page.getByRole('button', { name: '换宠', exact: true })
  const bench = page.locator('.battle-dock__pets')
  await switchTab.click()
  await expect(bench.locator('button:enabled')).toHaveCount(4)
  await bench.getByRole('button', { name: '休罗斯', exact: true }).click()
  await expect(acting).toHaveCount(1)
  await switchTab.click()
  await expect(bench.getByRole('button', { name: '休罗斯', exact: true })).toBeDisabled()
  await expect(bench.locator('button:enabled')).toHaveCount(3)
  await bench.getByRole('button', { name: '迪兰特', exact: true }).click()
  await expect(page.locator('.double-sprite.left[data-pet="迪兰特"]')).toHaveCount(1, { timeout: 30000 })
  await expect(page.locator('.double-sprite.left[data-pet="休罗斯"]')).toHaveCount(1)
  await expect(acting).toHaveCount(1, { timeout: 30000 })
  await expectFieldOrder()
})

test('moving to the front preserves each live SWF document', async ({ page }) => {
  test.setTimeout(90_000)
  await seedPersonalTeams(page)
  await prepareLocalBattle(page, 0, doublesRules, 'swf', true)
  // Keep real sandbox frames and the adapter's navigation guard. Only stub movie playback.
  const player = `<script>
    addEventListener('message', event => {
      if (event.data.type !== 'arcadia-swf-connect') return
      const port = event.ports[0]
      port.onmessage = ({data}) => {
        if (data.type === 'load') port.postMessage({
          v: 1, instance: data.instance, task: data.task, seq: 1, type: 'ready', states: ['待机']
        })
      }
    })
  </script>`
  await page.route(/\/src\/services\/swf\/swf-player\.html\?.*raw/, route =>
    route.fulfill({ contentType: 'application/javascript', body: 'export default ' + JSON.stringify(player) }),
  )
  await page.goto('/local-battle?autoStart=1')
  const move = page.getByRole('button', { name: /^搏斗 ·/ })
  await expect(move).toBeEnabled({ timeout: 30000 })
  const movies = page.locator('.double-sprite iframe[title="精灵动画"]')
  const fallback = page.locator('.double-sprite [data-testid="pet-static-fallback"]')
  await expect(movies).toHaveCount(4)
  await expect(fallback).toHaveCount(0)
  const frames = await Promise.all((await movies.elementHandles()).map(movie => movie.contentFrame()))
  const promoted = page.locator('.double-sprite.left:not(.rear)[data-pet="卡罗特"]')
  await expect(promoted).toHaveCount(0)
  await move.click()
  await expect(page.locator('.double-sprite.rear.acting')).toHaveAttribute('data-pet', '卡罗特')
  await move.click()
  await expect(promoted).toHaveCount(1)
  await expect(page.locator('.battle-actor')).toHaveCount(1, { timeout: 30000 })
  expect(frames.every(frame => frame && !frame.isDetached())).toBe(true)
  await expect(movies).toHaveCount(4)
  await expect(fallback).toHaveCount(0)
})

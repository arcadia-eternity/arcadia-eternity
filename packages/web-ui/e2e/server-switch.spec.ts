import { expect, test } from 'playwright/test'
import { createSingleProcessApp } from '../../server/src/runtime/app'

test('rechecks publication after lobby load before admitting a player to the queue', async ({ page, baseURL }) => {
  test.setTimeout(60_000)
  const server = createSingleProcessApp({ port: 0, host: '127.0.0.1', corsOrigins: [new URL(baseURL!).origin] })
  try {
    await server.start()
    const backendOrigin = `http://127.0.0.1:${server.address!.port}`
    await page.route('**/arcadia-client.json', route =>
      route.fulfill({ json: { schemaVersion: 1, backendOrigin, allowServerSelection: true } }),
    )
    await page.route('https://**', route => route.abort('connectionreset'))
    await page.goto('/')
    const match = page.getByTestId('start-matchmaking-button')
    await expect(match).toBeEnabled()
    const runtimeId = server.environments.descriptor().id
    const requests: string[] = []
    page.on('request', request => {
      if (request.url().startsWith(backendOrigin + '/api/v1/environments')) requests.push(request.url())
    })
    server.environments.setPublication([{ runtimeId, enabled: true, public: true, matchmaking: false }], runtimeId)
    await match.click()
    await expect(page.getByText(/这个环境未开放匹配/).first()).toBeVisible()
    await expect(page.getByTestId('matchmaking-waiting')).toHaveCount(0)
    expect(requests).toEqual([backendOrigin + '/api/v1/environments?doubles=1'])
  } finally {
    await server.stop()
  }
})

test('standalone web switches in place, preserves a queue on cancel and returns to the selected server', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000)
  const start = () => createSingleProcessApp({ port: 0, host: '127.0.0.1', corsOrigins: [new URL(baseURL!).origin] })
  const first = start()
  const second = start()
  try {
    await first.start()
    await second.start()
    const initial = `http://127.0.0.1:${first.address!.port}`
    const next = `http://127.0.0.1:${second.address!.port}`
    await page.route('**/arcadia-client.json', route =>
      route.fulfill({ json: { schemaVersion: 1, backendOrigin: initial, allowServerSelection: true } }),
    )
    await page.goto('/matchmaking')
    await expect(page).toHaveURL(/\/$/)
    const connection = page.getByTestId('server-connection')
    const picker = connection.getByRole('link', { name: '切换服务器' })
    const submit = page.getByRole('button', { name: '连接并切换' })
    const address = page.getByLabel('服务器地址', { exact: true })
    await expect(connection).toContainText(initial)
    await expect(page.getByTestId('matchmaking-queue-count')).toHaveText('0 人')
    await page.getByTestId('start-matchmaking-button').click()
    await expect(page.getByTestId('matchmaking-waiting')).toContainText('寻找对手')
    await picker.click()
    await address.fill(next)
    await submit.click()
    await page.getByRole('button', { name: '留在当前服务器' }).click()
    await expect(connection).toContainText(initial)
    await expect(page.getByTestId('background-matchmaking')).toContainText('寻找对手')
    await submit.click()
    await page.getByRole('button', { name: '确认切换' }).click()
    await expect(page).toHaveURL(/\/lobby$/)
    await expect(connection).toContainText(next)
    await expect(page.getByTestId('start-matchmaking-button')).toBeEnabled()
    await connection.getByRole('link', { name: /游客/ }).click()
    await expect(page.getByTestId('account-server-address')).toHaveText(next)
    await page.reload()
    await expect(page.getByTestId('account-server-address')).toHaveText(next)
    await page.getByRole('link', { name: '切换服务器' }).click()
    await page.getByRole('button', { name: '切换到此服' }).click()
    await expect(page.getByTestId('account-server-address')).toHaveText(initial)
    expect(page.context().pages()).toHaveLength(1)
  } finally {
    await Promise.all([first.stop(), second.stop()])
  }
})

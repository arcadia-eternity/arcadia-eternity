import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, defineComponent, inject, provide, reactive, type ComputedRef } from 'vue'
import type { PreparedPersonalEnvironment } from '@/services/personalEnvironment'
import LobbyPage from '../lobbyPage.vue'

const deployment = vi.hoisted(() => ({ desktop: false }))
vi.mock('@/bootstrap/deployment', () => ({
  canSelectBackend: () => deployment.desktop,
}))
const remotePlay = vi.fn()
const push = vi.fn()
const refreshEnvironments = vi.fn()
const createRoom = vi.fn()
const setPersonalEnvironment = vi.fn()
const switchServer = vi.fn()
const confirmSwitch = vi.fn()
let battleClient: { currentState: { status: string }; serverUrl: string; isConnected: boolean }
let privateRoom: {
  currentRoom: { status: string; config: { roomCode: string } } | null
  isSwitchingServer: boolean
  personalEnvironment: PreparedPersonalEnvironment | undefined
  setPersonalEnvironment: typeof setPersonalEnvironment
  environments: Array<{
    id: string
    packages: { name: string; version: string }[]
    executionPolicy?: 'server' | 'peer'
    peerRevision?: string
    isDefault?: boolean
    environmentVersion?: string
    environmentName?: string
  }>
  refreshEnvironments: typeof refreshEnvironments
  createRoom: typeof createRoom
  switchServer: typeof switchServer
}
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/stores/privateRoom', () => ({ usePrivateRoomStore: () => privateRoom }))
vi.mock('@/stores/matchmaking', () => ({ useMatchmakingStore: () => ({ waiting: false }) }))
vi.mock('@/stores/battleClient', () => ({ useBattleClientStore: () => battleClient }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ invalidationReason: null }) }))
vi.mock('@/utils/env', () => ({ isDesktop: false }))
vi.mock('element-plus', async importOriginal => ({
  ...(await importOriginal<typeof import('element-plus')>()),
  ElMessage: { error: vi.fn(), success: vi.fn() },
  ElMessageBox: { confirm: (...args: unknown[]) => confirmSwitch(...args) },
}))

const { ElSelect, ElOption } = await vi.importActual<typeof import('element-plus')>('element-plus')

function preparedPersonalEnvironment(): PreparedPersonalEnvironment {
  const descriptor: PreparedPersonalEnvironment['reference']['descriptor'] = {
    id: 'a'.repeat(64),
    protocolVersion: PROTOCOL_VERSION,
    executionPolicy: 'peer',
    peerRevision: 'personal-revision',
    runtime: { kind: 'native-v4', contentRevision: 'personal', coreBuildId: 'core', registryBuildId: 'registry' },
    packages: [{ name: '@player/custom', version: '1.0.0', projectId: 'custom', namespace: 'custom' }],
    resourceRevision: 'personal-resources',
    resources: [],
  }
  const rules = { schemaVersion: 1 as const }
  const content = { species: [], skills: [], marks: [] }
  const environment = { revision: 'personal-revision', data: content, modules: [] }
  return {
    reference: {
      kind: 'personal',
      protocolVersion: PROTOCOL_VERSION,
      descriptor,
      rules,
      source: { kind: 'file', name: 'custom.json' },
    },
    environment,
    content,
    acceptance: {
      environmentId: descriptor.id,
      protocolVersion: PROTOCOL_VERSION,
      resourceRevision: descriptor.resourceRevision,
      resourcesReady: true,
    },
    bundle: { format: 'arcadia.personal-environment', version: 1, descriptor, rules, environment, content },
    release: vi.fn(),
  }
}
let personalEnvironment: PreparedPersonalEnvironment

const stubs = {
  MatchmakingPanel: true,
  RouterLink: { template: '<a><slot /></a>' },
  ElIcon: { template: '<i><slot /></i>' },
  ElButton: {
    props: ['disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  SeerDialog: { template: '<div><slot /><slot name="footer" /></div>' },
  ElForm: { template: '<div><slot /></div>' },
  ElFormItem: { template: '<label><slot /></label>' },
  ElRadioGroup: defineComponent({
    props: ['modelValue'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      provide('test-radio-group', {
        selected: computed(() => props.modelValue),
        select: (value: unknown) => emit('update:modelValue', value),
      })
      return {}
    },
    template: '<div role="radiogroup"><slot /></div>',
  }),
  ElRadio: defineComponent({
    props: ['value'],
    setup() {
      return { group: inject<{ selected: ComputedRef<unknown>; select(value: unknown): void }>('test-radio-group')! }
    },
    template:
      '<label><input type="radio" :checked="group.selected.value === value" @change="group.select(value)" /><slot /></label>',
  }),
  ElSelect: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><slot /></select>',
  },
  ElOption: { props: ['label', 'value'], template: '<option :value="value">{{ label }}</option>' },
  ElInput: {
    props: ['modelValue', 'disabled', 'size'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  ElAlert: { template: '<div><slot /></div>' },
  PersonalEnvironmentPicker: {
    name: 'PersonalEnvironmentPicker',
    props: ['selection', 'prepared', 'disabled'],
    emits: ['choices', 'prepared', 'error'],
    setup: () => ({ result: personalEnvironment }),
    template:
      '<button v-if="selection" data-testid="accept-personal-environment" :disabled="disabled" @click="$emit(\'prepared\', result, selection)">选择并接受个人环境</button>',
  },
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  deployment.desktop = false
  remotePlay.mockReset().mockResolvedValue(undefined)
  personalEnvironment = preparedPersonalEnvironment()
  battleClient = reactive({
    currentState: { status: 'connected' },
    serverUrl: 'http://localhost:8102',
    isConnected: true,
  })
  privateRoom = reactive({
    currentRoom: null,
    isSwitchingServer: false,
    personalEnvironment: undefined,
    setPersonalEnvironment,
    environments: [],
    refreshEnvironments,
    createRoom,
    switchServer,
  })
  switchServer.mockReset().mockResolvedValue(undefined)
  confirmSwitch.mockReset().mockResolvedValue('confirm')
  setPersonalEnvironment.mockReset().mockImplementation(async (value: PreparedPersonalEnvironment) => {
    privateRoom.personalEnvironment = value
  })
  refreshEnvironments.mockImplementation(async () => {
    privateRoom.environments = [
      {
        id: 'official',
        packages: [],
        environmentName: '标准环境',
        isDefault: true,
        executionPolicy: 'server',
        peerRevision: 'official-material',
      },
      { id: 'ugc', packages: [{ name: '@example/slow', version: '1.0.0' }] },
    ]
  })
  createRoom.mockResolvedValue('ABC123')
})
afterEach(() => vi.unstubAllGlobals())

it('loads the current server catalog and submits the selected content when creating a server room', async () => {
  const page = mount(LobbyPage, { global: { stubs } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(refreshEnvironments).toHaveBeenCalledOnce()
  const select = page.get('[data-testid="room-environment-select"]')
  expect((select.element as HTMLSelectElement).selectedOptions[0].textContent).toBe('标准环境（服务器默认）')
  expect(page.text()).not.toContain('行动计时')
  expect(select.text()).toContain('@example/slow 1.0.0')
  await select.setValue('source/server/ugc')
  await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({ battleMode: 'server' }), 'ugc', undefined)
  expect(createRoom.mock.lastCall?.[0]).not.toHaveProperty('timerConfig')
  expect(push).toHaveBeenCalledWith('/room/ABC123')
})

it('keeps the server default available when the catalog is unavailable and clears incompatible selections on P2P switch', async () => {
  refreshEnvironments.mockRejectedValueOnce(new Error('offline'))
  const page = mount(LobbyPage, { global: { stubs } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('环境列表暂不可用')
  await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(createRoom).toHaveBeenLastCalledWith(expect.objectContaining({ battleMode: 'server' }), undefined, undefined)
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  await page.get('[data-testid="room-environment-select"]').setValue('source/server/ugc')
  await page
    .findAll('label')
    .find(label => label.text() === '房主运行对战')!
    .get('input')
    .setValue(true)
  expect(page.get('[data-testid="room-environment-select"]').text()).toContain('标准环境（服务器默认）')
  await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(createRoom).toHaveBeenLastCalledWith(expect.objectContaining({ battleMode: 'p2p' }), 'official', undefined)
})

it('selects the actual default when reopening with an unchanged catalog', async () => {
  const page = mount(LobbyPage, { global: { stubs: { ...stubs, ElSelect, ElOption } } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(page.get('[data-testid="room-environment-select"]').text()).toContain('标准环境（服务器默认）')
  await page
    .findAll('button')
    .find(button => button.text() === '取消')!
    .trigger('click')
  refreshEnvironments.mockResolvedValueOnce(undefined)
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(page.get('[data-testid="room-environment-select"]').text()).toContain('标准环境（服务器默认）')
  await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
  expect(createRoom).toHaveBeenLastCalledWith(expect.objectContaining({ battleMode: 'server' }), 'official', undefined)
})

it('keeps creation pending when reopening cancels the previous catalog request', async () => {
  const first = Promise.withResolvers<void>()
  const second = Promise.withResolvers<void>()
  refreshEnvironments.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
  const page = mount(LobbyPage, { global: { stubs } })
  const open = page.get('[data-testid="create-private-room-button"]')
  await open.trigger('click')
  await page
    .findAll('button')
    .find(button => button.text() === '取消')!
    .trigger('click')
  await open.trigger('click')
  first.reject(new Error('aborted'))
  await flushPromises()
  const create = page.get('[data-testid="confirm-create-private-room-button"]')
  expect(create.attributes('disabled')).toBeDefined()
  expect(page.text()).not.toContain('环境列表暂不可用')
  privateRoom.environments = [{ id: 'default', packages: [], isDefault: true }]
  second.resolve()
  await flushPromises()
  await create.trigger('click')
  expect(createRoom).toHaveBeenLastCalledWith(expect.objectContaining({ battleMode: 'server' }), 'default', undefined)
})

it('allows a local environment for P2P when the server only publishes server-hosted battles', async () => {
  refreshEnvironments.mockImplementationOnce(async () => {
    privateRoom.environments = [{ id: 'server', isDefault: true, executionPolicy: 'server', packages: [] }]
  })
  const page = mount(LobbyPage, { global: { stubs } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  await page
    .findAll('label')
    .find(label => label.text() === '房主运行对战')!
    .get('input')
    .setValue(true)
  const select = page.get('[data-testid="room-environment-select"]')
  const create = page.get('[data-testid="confirm-create-private-room-button"]')
  expect(select.findAll('option:not([hidden])').map(option => option.text())).toEqual(['导入环境…'])
  expect(create.attributes('disabled')).toBeDefined()
  const picker = page.getComponent({ name: 'PersonalEnvironmentPicker' })
  picker.vm.$emit('choices', [
    { id: 'cup', key: 'browser/cup', source: '此浏览器', name: '本地杯赛', environmentVersion: 'cup-v1' },
  ])
  await flushPromises()
  expect(select.get('option[hidden]').text()).toBe('选择对战环境')
  expect(select.findAll('option:not([hidden])').map(option => option.text())).toEqual(['本地杯赛', '导入环境…'])
  await select.setValue('version/cup-v1')
  expect(picker.props('selection')).toBe('browser/cup')
  expect(create.attributes('disabled')).toBeDefined()
  await page.get('[data-testid="accept-personal-environment"]').trigger('click')
  await flushPromises()
  expect(create.attributes('disabled')).toBeUndefined()
  await create.trigger('click')
  expect(createRoom).toHaveBeenCalledWith(
    expect.objectContaining({ battleMode: 'p2p' }),
    undefined,
    personalEnvironment.reference,
  )
  page.unmount()
})

it('offers a published peer-only environment only for player-hosted room creation', async () => {
  refreshEnvironments.mockImplementationOnce(async () => {
    privateRoom.environments = [
      { id: 'official', packages: [] },
      {
        id: 'peer',
        packages: [{ name: '@example/peer', version: '2.0.0' }],
        executionPolicy: 'peer',
        peerRevision: 'peer-material',
      },
    ]
  })
  const page = mount(LobbyPage, { global: { stubs } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(page.get('[data-testid="room-environment-select"]').text()).not.toContain('@example/peer')
  expect(page.text()).toContain('部分环境仅限房主运行')
  await page
    .findAll('label')
    .find(label => label.text() === '房主运行对战')!
    .get('input')
    .setValue(true)
  expect(page.get('[data-testid="room-environment-select"]').text()).toContain('@example/peer 2.0.0')
  await page.get('[data-testid="room-environment-select"]').setValue('source/server/peer')
  await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
  await flushPromises()
  expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({ battleMode: 'p2p' }), 'peer', undefined)
  page.unmount()
})

it('groups equal versions and keeps distinct versions selectable under the same name', async () => {
  refreshEnvironments.mockImplementationOnce(async () => {
    privateRoom.environments = [
      {
        id: 'published',
        environmentName: '公开杯赛',
        environmentVersion: 'version-one',
        packages: [],
        isDefault: true,
      },
    ]
  })
  const page = mount(LobbyPage, { global: { stubs } })
  await page.get('[data-testid="create-private-room-button"]').trigger('click')
  await flushPromises()
  const picker = page.getComponent({ name: 'PersonalEnvironmentPicker' })
  picker.vm.$emit('choices', [
    { id: 'cup', key: 'browser/cup', source: '此浏览器', name: '杯赛', environmentVersion: 'version-one' },
    { id: 'copy', key: 'saved/copy', source: '已保存', name: '杯赛副本', environmentVersion: 'version-one' },
    { id: 'cup2', key: 'browser/cup2', source: '此浏览器', name: '杯赛', environmentVersion: 'version-two' },
  ])
  await flushPromises()
  const select = page.get('[data-testid="room-environment-select"]')
  expect(select.findAll('option:not([hidden])').map(item => item.text())).toEqual([
    '杯赛 · version-one（服务器默认）',
    '杯赛 · version-two',
    '导入环境…',
  ])
  const create = page.get('[data-testid="confirm-create-private-room-button"]')
  await select.setValue('version/version-two')
  expect(picker.props('selection')).toBe('browser/cup2')
  expect(create.attributes('disabled')).toBeDefined()
  await page.get('[data-testid="accept-personal-environment"]').trigger('click')
  await flushPromises()
  expect(create.attributes('disabled')).toBeUndefined()
  await select.setValue('version/version-one')
  await page
    .findAll('label')
    .find(label => label.text() === '服务器对战')!
    .get('input')
    .setValue(true)
  await create.trigger('click')
  expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({ battleMode: 'server' }), 'published', undefined)
  page.unmount()
})

it.each(['pending', 'selected'] as const)(
  'creates a personal room independently of a %s server catalog',
  async catalogState => {
    let finishCatalog!: () => void
    if (catalogState === 'pending') {
      refreshEnvironments.mockImplementationOnce(
        () =>
          new Promise<void>(resolve => {
            finishCatalog = resolve
          }),
      )
    } else {
      refreshEnvironments.mockImplementationOnce(async () => {
        privateRoom.environments = [
          {
            id: 'peer',
            packages: [{ name: '@server/peer', version: '2.0.0' }],
            executionPolicy: 'peer',
            peerRevision: 'peer-material',
          },
        ]
      })
    }
    const page = mount(LobbyPage, { global: { stubs } })
    await page.get('[data-testid="create-private-room-button"]').trigger('click')
    await flushPromises()
    await page
      .findAll('label')
      .find(label => label.text() === '房主运行对战')!
      .get('input')
      .setValue(true)
    if (catalogState === 'selected')
      await page.get('[data-testid="room-environment-select"]').setValue('source/server/peer')
    await page.get('[data-testid="room-environment-select"]').setValue('import')
    expect(page.get('[data-testid="confirm-create-private-room-button"]').attributes('disabled')).toBeDefined()
    expect(createRoom).not.toHaveBeenCalled()

    await page.get('[data-testid="accept-personal-environment"]').trigger('click')
    await flushPromises()
    expect(setPersonalEnvironment).toHaveBeenCalledWith(personalEnvironment)
    expect(
      privateRoom.environments.some(environment => environment.id === personalEnvironment.reference.descriptor.id),
    ).toBe(false)
    expect(page.get('[data-testid="confirm-create-private-room-button"]').attributes('disabled')).toBeUndefined()
    await page.get('[data-testid="confirm-create-private-room-button"]').trigger('click')
    await flushPromises()
    expect(createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ battleMode: 'p2p' }),
      undefined,
      personalEnvironment.reference,
    )
    expect(push).toHaveBeenCalledWith('/room/ABC123')
    finishCatalog?.()
    await flushPromises()
    page.unmount()
  },
)

it('shows the paired server without a switch or local-host entry', () => {
  const page = mount(LobbyPage, { global: { stubs } })
  const docs = page.get('.lobby-links a[href="https://battle-docs.yuuinih.com/"]')
  expect(docs.text()).toBe('创作者文档')
  expect(docs.attributes('target')).toBe('_blank')
  expect(page.get('[data-testid="current-server-address"]').text()).toBe(battleClient.serverUrl)
  expect(page.text()).toContain('服务器详情')
  expect(page.find('[data-testid="server-address-input"]').exists()).toBe(false)
  expect(page.find('[data-testid="start-local-server-button"]').exists()).toBe(false)
})

it('shows the desktop connection and links to the server picker', async () => {
  deployment.desktop = true
  const openServerWebsite = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('arcadiaDesktop', { openRemotePlay: remotePlay, openServerWebsite })
  const page = mount(LobbyPage, { global: { stubs } })
  await flushPromises()
  await page.get('.lobby-links a[href="https://battle-docs.yuuinih.com/"]').trigger('click')
  expect(openServerWebsite).toHaveBeenCalledWith({ url: 'https://battle-docs.yuuinih.com/' })
  expect(page.get('[data-testid="current-server-address"]').text()).toBe(battleClient.serverUrl)
  expect(page.find('[data-testid="server-address-input"]').exists()).toBe(false)
  expect(page.find('[data-testid="connect-server-button"]').exists()).toBe(false)
  expect(remotePlay).not.toHaveBeenCalled()
  expect(switchServer).not.toHaveBeenCalled()
})

it('keeps an existing manager room when visiting the lobby', async () => {
  deployment.desktop = true
  vi.stubGlobal('arcadiaDesktop', { openRemotePlay: remotePlay })
  privateRoom.currentRoom = { status: 'started', config: { roomCode: 'ABC123' } }
  const page = mount(LobbyPage, { global: { stubs } })
  await flushPromises()
  expect(page.text()).toContain('回到房间 (ABC123)')
  expect(privateRoom.currentRoom?.config.roomCode).toBe('ABC123')
  expect(remotePlay).not.toHaveBeenCalled()
  expect(confirmSwitch).not.toHaveBeenCalled()
  expect(switchServer).not.toHaveBeenCalled()
})

it('links to server management without starting a host or abandoning the room', async () => {
  deployment.desktop = true
  privateRoom.currentRoom = { status: 'started', config: { roomCode: 'ABC123' } }
  const page = mount(LobbyPage, { global: { stubs } })
  expect(page.text()).toContain('切换服务器')
  expect(page.find('[data-testid="start-local-server-button"]').exists()).toBe(false)
  expect(switchServer).not.toHaveBeenCalled()
})

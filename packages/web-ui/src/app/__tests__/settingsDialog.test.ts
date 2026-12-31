import { BattleMessageType } from '@arcadia-eternity/const'
import { defaultSettings, type Envelope } from '@arcadia-eternity/local-profile'
import { shallowMount } from '@vue/test-utils'
import ElementPlus, { ElButton, ElDialog, ElFormItem, ElSwitch } from 'element-plus'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { effectScope, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { AppBootstrap } from '@/app/bootstrap'
import { loadDeploymentConfig } from '@/bootstrap/deployment'
import { readPackageSourceSettings } from '@/services/packageSources'
import { flushProfile, initializeProfile, rawProfileData } from '@/services/profile'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useSettingsDialog } from '../settingsDialog'

let pinia: ReturnType<typeof createPinia>
let scope: ReturnType<typeof effectScope>

beforeEach(async () => {
  localStorage.clear()
  let saved: Envelope | null = null
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.stubGlobal('arcadiaDesktop', {
    async profile(input: { action: 'raw' | 'read' } | { action: 'commit'; next: Envelope }) {
      if (input.action === 'commit') saved = structuredClone(input.next)
      return { value: input.action === 'raw' && saved ? JSON.stringify(saved) : saved }
    },
  })
  await initializeProfile()
  pinia = createPinia()
  setActivePinia(pinia)
  scope = effectScope()
})

afterEach(async () => {
  await flushProfile()
  scope.stop()
  disposePinia(pinia)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

async function openSettings() {
  const dialog = scope.run(useSettingsDialog)!
  dialog.showEditDialog.value = true
  await nextTick()
  await flushProfile()
  return dialog
}

it('binds the app switches to drafts for both Cancel and the dialog close control', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ schemaVersion: 1, backendOrigin: location.origin }))
  await loadDeploymentConfig()
  vi.spyOn(AppBootstrap.prototype, 'runAll').mockResolvedValue([])
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/profile', name: 'Profile', component: {} }],
  })
  await router.push('/profile')
  const app = shallowMount(App, {
    global: {
      plugins: [router, pinia, ElementPlus],
      renderStubDefaultSlot: true,
      stubs: {
        ElDialog: {
          name: 'ElDialog',
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<section v-if="modelValue"><slot/><slot name="footer"/></section>',
        },
      },
    },
  })
  try {
    const button = (label: string) => app.findAllComponents(ElButton).find(item => item.text() === label)!
    const control = (label: string) =>
      app
        .findAllComponents(ElFormItem)
        .find(item => item.props('label') === label)!
        .getComponent(ElSwitch)
    for (const dismiss of ['cancel', 'close']) {
      await button('设置').trigger('click')
      const modal = app.getComponent(ElDialog)
      expect(modal.props('modelValue')).toBe(true)
      expect(control('全局静音').props('modelValue')).toBe(false)
      expect(control('使用镜像源').props('modelValue')).toBe(true)
      control('全局静音').vm.$emit('update:modelValue', true)
      control('使用镜像源').vm.$emit('update:modelValue', false)
      await nextTick()
      expect(control('全局静音').props('modelValue')).toBe(true)
      expect(control('使用镜像源').props('modelValue')).toBe(false)
      if (dismiss === 'cancel') await button('取消').trigger('click')
      else modal.vm.$emit('update:modelValue', false)
      await nextTick()
      expect(modal.props('modelValue')).toBe(false)
      expect(useGameSettingStore().mute).toBe(false)
      expect(readPackageSourceSettings().useMirrors).toBe(true)
    }
  } finally {
    app.unmount()
  }
})

it('discards the game, log and download drafts together when the dialog closes without saving', async () => {
  const dialog = await openSettings()
  const settings = useGameSettingStore()
  const before = await rawProfileData()
  const sources = readPackageSourceSettings()
  dialog.gameDraft.value.mute = true
  dialog.gameDraft.value.musicVolume = 0
  dialog.gameDraft.value.toggleLogType(BattleMessageType.Damage)
  dialog.packageSourcesDraft.value.useMirrors = !sources.useMirrors
  expect(settings.mute).toBe(false)
  expect(settings.visibleLogTypes.has(BattleMessageType.Damage)).toBe(true)
  dialog.showEditDialog.value = false
  await nextTick()
  await flushProfile()
  expect(await rawProfileData()).toEqual(before)
  expect(readPackageSourceSettings()).toEqual(sources)

  settings.musicVolume = 31
  dialog.showEditDialog.value = true
  await nextTick()
  expect(dialog.gameDraft.value.mute).toBe(false)
  expect(dialog.gameDraft.value.musicVolume).toBe(31)
  expect(dialog.gameDraft.value.visibleLogTypes.has(BattleMessageType.Damage)).toBe(true)
  expect(dialog.packageSourcesDraft.value).toEqual(sources)
})

it('keeps all edits pending for invalid sources, then persists only edited fields across reload', async () => {
  const dialog = await openSettings()
  const before = await rawProfileData()
  const draft = dialog.gameDraft.value
  draft.background = 'arena'
  draft.battleMusic = 'battle'
  draft.mute = true
  draft.musicMute = true
  draft.soundMute = true
  draft.musicVolume = 0
  draft.showAllLogTypes()
  expect(draft.visibleLogTypes.size).toBe(Object.values(BattleMessageType).length)
  draft.resetLogTypesToDefault()
  expect([...draft.visibleLogTypes]).toEqual(defaultSettings().visibleLogTypes)
  draft.hideAllLogTypes()
  draft.toggleLogType(BattleMessageType.Heal)
  dialog.packageSourcesDraft.value.npmRegistry = 'http://invalid.test'
  expect(dialog.saveSettings()).toBe(false)
  expect(dialog.showEditDialog.value).toBe(true)
  expect(dialog.activeSettingTab.value).toBe('sources')
  expect(dialog.packageSourcesError.value).toContain('HTTPS')
  await flushProfile()
  expect(await rawProfileData()).toEqual(before)

  useGameSettingStore().soundVolume = 23
  dialog.packageSourcesDraft.value.npmRegistry = 'https://registry.test'
  expect(dialog.saveSettings()).toBe(true)
  expect(dialog.showEditDialog.value).toBe(false)
  draft.hideAllLogTypes()
  await flushProfile()
  disposePinia(pinia)
  await initializeProfile()
  pinia = createPinia()
  setActivePinia(pinia)
  const restored = useGameSettingStore()
  expect(restored.$state).toMatchObject({
    background: 'arena',
    battleMusic: 'battle',
    mute: true,
    musicMute: true,
    soundMute: true,
    musicVolume: 0,
    soundVolume: 23,
  })
  expect([...restored.visibleLogTypes]).toEqual([BattleMessageType.Heal])
  expect(readPackageSourceSettings().npmRegistry).toBe('https://registry.test/')
})

it('keeps SWF quality in the device draft until saved and outside the player profile', async () => {
  const dialog = await openSettings()
  const settings = useGameSettingStore()
  dialog.gameDraft.value.swfQuality = 'high'
  expect(settings.swfQuality).toBe('auto')
  expect(dialog.saveSettings()).toBe(true)
  expect(settings.swfQuality).toBe('high')
  expect(localStorage.getItem('swf.quality')).toBe('high')
  await flushProfile()
  expect(JSON.stringify(await rawProfileData())).not.toContain('swfQuality')
  settings.swfQuality = 'auto'
})

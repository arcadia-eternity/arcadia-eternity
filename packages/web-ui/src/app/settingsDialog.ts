import { ref, watch } from 'vue'
import { createLogFilter, useGameSettingStore } from '@/stores/gameSetting'
import { readPackageSourceSettings, savePackageSources } from '@/services/packageSources'

export function useSettingsDialog() {
  const settings = useGameSettingStore()
  const showEditDialog = ref(false)
  const activeSettingTab = ref('game')
  const packageSourcesDraft = ref(readPackageSourceSettings())
  const packageSourcesError = ref('')

  function editGameSettings() {
    const { visibleLogTypes, ...initial } = settings.$state
    const initialLogs = new Set(visibleLogTypes)
    const draft = { ...initial, ...createLogFilter(initialLogs) }
    return { initial, initialLogs, draft }
  }
  let edit = editGameSettings()
  const gameDraft = ref(edit.draft)
  watch(showEditDialog, visible => {
    if (!visible) return
    edit = editGameSettings()
    gameDraft.value = edit.draft
    packageSourcesDraft.value = readPackageSourceSettings()
    packageSourcesError.value = ''
  })

  function saveSettings() {
    try {
      savePackageSources(packageSourcesDraft.value)
      packageSourcesError.value = ''
    } catch (error) {
      packageSourcesError.value = error instanceof Error ? error.message : '下载源无效'
      activeSettingTab.value = 'sources'
      return false
    }
    // Other controls can update the live settings while the dialog is open.
    const { initial, initialLogs } = edit
    for (const key of Object.keys(initial) as (keyof typeof initial)[]) {
      if (gameDraft.value[key] !== initial[key]) Object.assign(settings, { [key]: gameDraft.value[key] })
    }
    const logs = gameDraft.value.visibleLogTypes
    if (logs.size !== initialLogs.size || [...logs].some(type => !initialLogs.has(type))) {
      settings.visibleLogTypes = new Set(logs)
    }
    showEditDialog.value = false
    return true
  }

  return { showEditDialog, activeSettingTab, gameDraft, packageSourcesDraft, packageSourcesError, saveSettings }
}

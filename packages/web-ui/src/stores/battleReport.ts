import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { LocalBattleReportManager, type LocalBattleReport, type LocalReportRead } from '@/utils/localBattleReport'

export const useBattleReportStore = defineStore('battleReport', () => {
  const localReportRead = shallowRef<LocalReportRead>({ status: 'ready', reports: [] })
  const localBattleReports = computed(() =>
    localReportRead.value.status === 'ready' ? localReportRead.value.reports : [],
  )
  const currentLocalBattleReport = ref<LocalBattleReport | null>(null)

  const loadLocalBattleReports = () => {
    localReportRead.value = LocalBattleReportManager.readReports()
  }

  const deleteLocalBattleReport = (reportId: string) => {
    const success = LocalBattleReportManager.deleteReport(reportId)
    loadLocalBattleReports()
    return success
  }

  const loadLocalBattleReport = (reportId: string) => {
    const report = LocalBattleReportManager.getReport(reportId)
    if (report) {
      currentLocalBattleReport.value = report
      console.debug('Local battle report loaded successfully:', reportId)
    } else {
      currentLocalBattleReport.value = null
      console.warn('Local battle report not found:', reportId)
    }
    return report
  }

  const exportLocalBattleReport = (reportId: string) => {
    LocalBattleReportManager.exportReport(reportId)
  }

  const importLocalBattleReport = async (file: File) => {
    const success = await LocalBattleReportManager.importReport(file)
    loadLocalBattleReports()
    return success
  }

  const clearAllLocalBattleReports = (expectedCorruptRaw?: string) => {
    const success = LocalBattleReportManager.clearAllReports(expectedCorruptRaw)
    loadLocalBattleReports()
    return success
  }

  const exportRawReports = () => {
    if (localReportRead.value.status === 'corrupt') LocalBattleReportManager.exportRawReports(localReportRead.value.raw)
  }
  const statistics = computed(() => LocalBattleReportManager.getStatistics(localBattleReports.value))

  return {
    localBattleReports,
    localReportRead,
    exportRawReports,
    currentLocalBattleReport,
    loadLocalBattleReports,
    deleteLocalBattleReport,
    loadLocalBattleReport,
    exportLocalBattleReport,
    importLocalBattleReport,
    clearAllLocalBattleReports,
    statistics,
  }
})

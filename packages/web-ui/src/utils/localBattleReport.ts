import { ElMessage } from 'element-plus'
import { nanoid } from 'nanoid'
import type { BattleRecord } from '@/types/localBattleRecord'

export interface LocalBattleReport {
  id: string
  name: string
  battleRecord: BattleRecord
  savedAt: string
  description?: string
}

export type LocalReportRead =
  { status: 'ready'; reports: LocalBattleReport[] } | { status: 'corrupt'; raw: string } | { status: 'unavailable' }

export class LocalBattleReportManager {
  private static readonly STORAGE_KEY = 'local_battle_reports'
  private static readonly MAX_REPORTS = 50

  static readReports(): LocalReportRead {
    let raw: string | null
    try {
      raw = localStorage.getItem(this.STORAGE_KEY)
    } catch {
      return { status: 'unavailable' }
    }
    if (raw === null) return { status: 'ready', reports: [] }

    let reports: unknown
    try {
      reports = JSON.parse(raw)
    } catch {
      return { status: 'corrupt', raw }
    }
    if (!Array.isArray(reports) || !reports.every(this.validateReportStructure)) return { status: 'corrupt', raw }
    reports.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
    return { status: 'ready', reports }
  }

  static getLocalReports(): LocalBattleReport[] {
    const result = this.readReports()
    return result.status === 'ready' ? result.reports : []
  }

  private static writableReports(): LocalBattleReport[] | null {
    const result = this.readReports()
    if (result.status === 'ready') return result.reports
    ElMessage.error(
      result.status === 'corrupt' ? '本地战报已损坏，请前往本地战报管理导出原文' : '无法读取本地战报，请重试',
    )
    return null
  }

  private static writeReports(reports: LocalBattleReport[], successMessage: string): boolean {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(reports))
    } catch (error) {
      console.error('Failed to write local battle reports:', error)
      ElMessage.error('写入本地战报失败，请检查存储空间')
      return false
    }
    ElMessage.success(successMessage)
    return true
  }

  static saveReport(battleRecord: BattleRecord, name?: string, description?: string): boolean {
    const reports = this.writableReports()
    if (!reports) return false
    const existing = reports.findIndex(r => r.battleRecord.id === battleRecord.id)
    const localReport: LocalBattleReport = {
      id: reports[existing]?.id ?? nanoid(),
      name: name || `${battleRecord.player_a_name} vs ${battleRecord.player_b_name}`,
      battleRecord,
      savedAt: new Date().toISOString(),
      description,
    }
    if (existing >= 0) reports.splice(existing, 1)
    reports.unshift(localReport)
    return this.writeReports(
      reports.slice(0, this.MAX_REPORTS),
      existing >= 0 ? '战报已更新到本地' : '战报已保存到本地',
    )
  }

  static deleteReport(reportId: string): boolean {
    const reports = this.writableReports()
    if (!reports) return false
    const filteredReports = reports.filter(r => r.id !== reportId)
    if (filteredReports.length === reports.length) {
      ElMessage.warning('未找到要删除的战报')
      return false
    }
    return this.writeReports(filteredReports, '战报已删除')
  }

  static getReport(reportId: string): LocalBattleReport | null {
    return this.getLocalReports().find(r => r.id === reportId) ?? null
  }

  static exportReport(reportId: string): void {
    const report = this.getReport(reportId)
    if (!report) {
      ElMessage.error('未找到要导出的战报')
      return
    }
    this.download(JSON.stringify(report, null, 2), `battle_report_${report.name}`)
  }

  static exportRawReports(raw: string): void {
    this.download(raw, 'local_battle_reports')
  }

  private static download(content: string, name: string) {
    try {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
      link.download = `${name}_${new Date().toISOString().split('T')[0]}.json`
      try {
        link.click()
      } finally {
        URL.revokeObjectURL(link.href)
      }
      ElMessage.success('战报已导出')
    } catch (error) {
      console.error('Failed to export battle report:', error)
      ElMessage.error('导出战报失败')
    }
  }

  static async importReport(file: File): Promise<boolean> {
    let content: string
    try {
      content = await file.text()
    } catch {
      ElMessage.error('读取文件失败')
      return false
    }
    let report: unknown
    try {
      report = JSON.parse(content)
    } catch {
      ElMessage.error('战报文件格式不正确')
      return false
    }
    if (!this.validateReportStructure(report)) {
      ElMessage.error('战报文件格式不正确')
      return false
    }

    const reports = this.writableReports()
    if (!reports) return false
    const { battleRecord } = report
    if (reports.some(entry => entry.battleRecord.id === battleRecord.id)) {
      ElMessage.warning('这场战斗的战报已存在')
      return false
    }
    reports.unshift({ ...report, id: nanoid(), savedAt: new Date().toISOString() })
    return this.writeReports(reports.slice(0, this.MAX_REPORTS), '战报导入成功')
  }

  private static validateReportStructure(report: unknown): report is LocalBattleReport {
    if (!report || typeof report !== 'object') return false
    const r = report as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.savedAt !== 'string') return false
    if (!r.battleRecord || typeof r.battleRecord !== 'object') return false
    const br = r.battleRecord as Record<string, unknown>
    return (
      typeof br.id === 'string' &&
      Array.isArray(br.battle_messages) &&
      typeof br.player_a_name === 'string' &&
      typeof br.player_b_name === 'string'
    )
  }

  static clearAllReports(expectedCorruptRaw?: string): boolean {
    try {
      const current = this.readReports()
      if (
        expectedCorruptRaw === undefined
          ? current.status !== 'ready'
          : current.status !== 'corrupt' || current.raw !== expectedCorruptRaw
      ) {
        ElMessage.error('本地战报已变更或无法读取，请重试')
        return false
      }
      localStorage.removeItem(this.STORAGE_KEY)
      ElMessage.success('已清空所有本地战报')
      return true
    } catch (error) {
      console.error('Failed to clear battle reports:', error)
      ElMessage.error('清空战报失败')
      return false
    }
  }

  static getStatistics(reports = this.getLocalReports()) {
    return {
      total: reports.length,
      maxAllowed: this.MAX_REPORTS,
      oldestDate: reports.length > 0 ? reports[reports.length - 1].savedAt : null,
      newestDate: reports.length > 0 ? reports[0].savedAt : null,
    }
  }
}

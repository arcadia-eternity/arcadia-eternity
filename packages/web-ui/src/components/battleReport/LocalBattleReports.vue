<template>
  <div class="local-battle-reports seer-ui seer-controls seer-window">
    <h1 class="seer-title">本地战报</h1>
    <div v-if="localReportRead.status === 'ready'" class="archive-tools">
      <div class="capacity">
        <label for="report-count">
          已保存 <strong>{{ statistics.total }} / {{ statistics.maxAllowed }}</strong> ·
          {{ Math.round((statistics.total / statistics.maxAllowed) * 100) }}%
        </label>
        <progress
          id="report-count"
          class="seer-progress"
          :value="statistics.total"
          :max="statistics.maxAllowed"
        ></progress>
        <small v-if="statistics.newestDate">最近保存　{{ formatDate(statistics.newestDate) }}</small>
      </div>
      <div class="archive-actions">
        <input ref="reportFile" type="file" hidden accept=".json" @change="handleImportReport" />
        <SeerButton variant="reflect" @click="reportFile?.click()">
          <el-icon><Upload /></el-icon>导入战报
        </SeerButton>

        <SeerButton type="danger" plain :icon="Delete" @click="handleClearAll" :disabled="!localBattleReports.length">
          清空所有
        </SeerButton>
      </div>
    </div>

    <!-- 战报列表 -->
    <div class="reports-section">
      <div v-if="localReportRead.status !== 'ready'" role="alert" class="flex flex-wrap items-center gap-3">
        <span>{{ localReportRead.status === 'corrupt' ? '本地战报已损坏' : '无法读取本地战报' }}</span>
        <SeerButton @click="battleReportStore.loadLocalBattleReports()">重试读取</SeerButton>
        <template v-if="localReportRead.status === 'corrupt'">
          <SeerButton type="primary" :icon="Download" @click="battleReportStore.exportRawReports()">导出原文</SeerButton>
          <SeerButton type="danger" :icon="Delete" @click="handleClearAll">清空所有</SeerButton>
        </template>
      </div>
      <div v-else-if="localBattleReports.length === 0" class="empty-state">
        <el-icon><Document /></el-icon>
        <h3 class="seer-section-label">暂无本地战报</h3>
        <p>可在战报详情中保存，或从本机导入 JSON 战报。</p>
        <SeerButton variant="reflect" class="mt-3" @click="reportFile?.click()">导入战报文件</SeerButton>
      </div>

      <div v-else class="reports-grid">
        <div v-for="report in localBattleReports" :key="report.id" class="report-card seer-inset seer-scan">
          <div class="card-header">
            <h3 class="card-title">{{ report.name }}</h3>
            <div class="card-actions">
              <el-dropdown popper-class="seer-menu" @command="(command: string) => handleReportAction(command, report)">
                <button class="seer-tab" aria-label="战报操作">
                  <el-icon><MoreFilled /></el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="play">
                      <el-icon><VideoPlay /></el-icon>
                      播放战报
                    </el-dropdown-item>
                    <el-dropdown-item command="export">
                      <el-icon><Download /></el-icon>
                      导出文件
                    </el-dropdown-item>
                    <el-dropdown-item command="delete" divided>
                      <el-icon><Delete /></el-icon>
                      删除战报
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>

          <div class="card-content">
            <div class="battle-info">
              <div class="players">
                <span class="player-name">{{ report.battleRecord.player_a_name }}</span>
                <span class="vs seer-trapezoid">VS</span>
                <span class="player-name">{{ report.battleRecord.player_b_name }}</span>
              </div>

              <div class="battle-meta">
                <div class="meta-item">
                  <span class="label">战斗结果:</span>
                  <span class="value">{{ getBattleResultText(report.battleRecord.battle_result) }}</span>
                </div>
                <div class="meta-item">
                  <span class="label">战斗时长:</span>
                  <span class="value">
                    {{
                      report.battleRecord.duration_seconds ? formatDuration(report.battleRecord.duration_seconds) : '-'
                    }}
                  </span>
                </div>
                <div class="meta-item">
                  <span class="label">保存时间:</span>
                  <span class="value">{{ formatDate(report.savedAt) }}</span>
                </div>
              </div>

              <div v-if="report.description" class="description">
                {{ report.description }}
              </div>
            </div>
          </div>

          <div class="card-footer">
            <SeerButton variant="reflect" tone="gold" @click="playReport(report)">
              <el-icon><VideoPlay /></el-icon>
              播放战报
            </SeerButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useBattleReportStore } from '@/stores/battleReport'
import { storeToRefs } from 'pinia'
import { ElMessageBox } from 'element-plus'
import { Upload, Delete, Document, MoreFilled, VideoPlay, Download } from '@element-plus/icons-vue'
import type { LocalBattleReport } from '@/utils/localBattleReport'

const router = useRouter()
const battleReportStore = useBattleReportStore()
const { localBattleReports, localReportRead, statistics } = storeToRefs(battleReportStore)
const reportFile = ref<HTMLInputElement>()

// 格式化日期
const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleString('zh-CN')
}

// 格式化持续时间
const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

// 获取战斗结果文本
const getBattleResultText = (result: string) => {
  const resultMap: Record<string, string> = {
    player_a_wins: '玩家A胜利',
    player_b_wins: '玩家B胜利',
    draw: '平局',
    abandoned: '未完成',
  }
  return resultMap[result] || result
}

// 播放战报
const playReport = (report: LocalBattleReport) => {
  // 设置当前本地战报
  battleReportStore.loadLocalBattleReport(report.id)
  // 跳转到播放页面
  router.push(`/local-battle-reports/${report.id}/play`)
}

// 处理战报操作
const handleReportAction = (command: string, report: LocalBattleReport) => {
  switch (command) {
    case 'play':
      playReport(report)
      break
    case 'export':
      battleReportStore.exportLocalBattleReport(report.id)
      break
    case 'delete':
      handleDeleteReport(report.id, report.name)
      break
  }
}

// 删除战报
const handleDeleteReport = async (reportId: string, reportName: string) => {
  try {
    await ElMessageBox.confirm(`确定要删除战报 "${reportName}" 吗？此操作不可撤销。`, '删除战报', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })

    battleReportStore.deleteLocalBattleReport(reportId)
  } catch {
    // 用户取消
  }
}

// 导入战报
const handleImportReport = async (event: Event) => {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await battleReportStore.importLocalBattleReport(file)
}

// 清空所有战报
const handleClearAll = async () => {
  const raw = localReportRead.value.status === 'corrupt' ? localReportRead.value.raw : undefined
  try {
    await ElMessageBox.confirm(`确定要清空所有本地战报吗？此操作不可撤销。`, '清空所有战报', {
      confirmButtonText: '清空',
      cancelButtonText: '取消',
      type: 'warning',
    })

    battleReportStore.clearAllLocalBattleReports(raw)
  } catch {
    // 用户取消
  }
}

// 加载本地战报
onMounted(() => {
  battleReportStore.loadLocalBattleReports()
})
</script>

<style scoped>
.local-battle-reports {
  width: min(96%, 1120px);
  margin: 16px auto;
  padding: clamp(15px, 3vw, 28px);
}
.archive-tools,
.archive-actions,
.card-header,
.players,
.meta-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.archive-tools {
  margin-block: 22px;
  flex-wrap: wrap;
}
.archive-actions {
  flex-wrap: wrap;
}
.capacity {
  display: grid;
  flex: 1 1 245px;
  max-width: 410px;
  gap: 6px;
  color: var(--seer-sub);
}
.capacity strong {
  color: var(--seer-gold);
  font: 18px var(--seer-number);
}
.capacity .seer-progress {
  color: var(--seer-green);
}
.empty-state {
  padding: 44px 0;
  text-align: center;
  color: var(--seer-sub);
}
.empty-state .el-icon {
  font-size: 48px;
  margin-bottom: 12px;
}
.reports-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
  gap: 16px;
}
.report-card {
  display: flex;
  flex-direction: column;
  overflow-wrap: anywhere;
}
.report-card:hover {
  border-color: var(--seer-rim);
}
.card-header {
  padding: 10px 14px;
  background: linear-gradient(#0b364b, transparent);
}
.card-title {
  margin: 0;
  color: var(--seer-cyan);
  font: 18px var(--seer-title);
}
.card-actions .seer-tab {
  padding-inline: 8px;
}
.card-content {
  padding-inline: 16px;
  flex: 1;
}
.players {
  justify-content: center;
  padding-block: 10px;
  font: 18px var(--seer-title);
}
.vs {
  font: italic 19px var(--seer-number);
  color: var(--seer-gold);
}
.meta-item {
  font-size: 14px;
  padding-block: 3px;
}
.label {
  flex: none;
  color: var(--seer-sub);
}
.description {
  color: var(--seer-sub);
  margin-top: 8px;
}
.card-footer {
  padding: 14px;
  text-align: center;
}
</style>

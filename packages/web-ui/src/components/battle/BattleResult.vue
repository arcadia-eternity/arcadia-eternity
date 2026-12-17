<script setup lang="ts">
import { computed, ref } from 'vue'
import BattleFrame from './BattleFrame.vue'
import { useBattleStore } from '@/stores/battle'
import { buildLocalBattleRecord } from '@/utils/buildLocalBattleRecord'
import { LocalBattleReportManager } from '@/utils/localBattleReport'
const props = defineProps<{ spectator: boolean; previewEndpoint?: string }>()
const emit = defineEmits<{ home: []; again: [] }>()
const store = useBattleStore()
const desktopPreview = !!window.arcadiaAuthorPreview
const isLocalBattle = computed(() => store.battleSource === 'local')
const battleResult = computed(() => {
  if (!store.isBattleEnd) return ''
  if (props.spectator && store.victor) {
    const winner = store.battleState?.players.find(player => player.id === store.victor)
    return winner ? `${winner.name} 获胜` : '对战结束'
  }
  return store.victor === store.playerId ? '胜利！' : store.victor ? '失败...' : '平局'
})

const finishedReport = computed(() => {
  if (!store.battleSource || store.battleSource === 'replay') return null
  const source = props.spectator ? 'spectator' : store.battleSource
  return buildLocalBattleRecord(store.log, store.battleState, source, store.playerId)
})
const savedBattleId = ref<string>()
const reportSaved = computed(() => !!finishedReport.value && savedBattleId.value === finishedReport.value.id)

function saveFinishedReport() {
  const report = finishedReport.value
  if (report && !reportSaved.value && LocalBattleReportManager.saveReport(report)) savedBattleId.value = report.id
}
</script>
<template>
  <div class="battle-result">
    <BattleFrame accent="gold" />
    <div class="battle-loading__eyebrow">对战结束</div>
    <h2>{{ battleResult }}</h2>
    <div class="battle-result__actions flex-wrap">
      <button class="battle-control" :disabled="!finishedReport || reportSaved" @click="saveFinishedReport">
        {{ reportSaved ? '已保存' : finishedReport ? '保存战报' : '保存战报（记录不完整）' }}
      </button>
      <button class="battle-control" @click="emit('again')">
        {{ previewEndpoint ? '返回备战' : isLocalBattle ? '再来一局' : '重新匹配' }}
      </button>
      <button v-if="!previewEndpoint || desktopPreview" class="battle-control" @click="emit('home')">
        {{ previewEndpoint ? '返回编辑器' : isLocalBattle ? '返回人机对战' : '返回大厅' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import victoryFlag from '@/assets/battle/result/result-victory.png'
import defeatFlag from '@/assets/battle/result/result-defeat.png'
import { useBattleStore } from '@/stores/battle'
import { buildLocalBattleRecord } from '@/utils/buildLocalBattleRecord'
import { LocalBattleReportManager } from '@/utils/localBattleReport'
const props = defineProps<{ spectator: boolean; previewEndpoint?: string }>()
const emit = defineEmits<{ home: []; again: [] }>()
const store = useBattleStore()
const desktopPreview = !!window.arcadiaAuthorPreview
const isLocalBattle = computed(() => store.battleSource === 'local')
const outcome = computed(() => {
  if (props.spectator || !store.victor) return
  return store.victor === store.playerId ? 'victory' : 'defeat'
})
const battleResult = computed(() => {
  if (!store.isBattleEnd) return ''
  if (props.spectator && store.victor) {
    const winner = store.battleState?.players.find(player => player.id === store.victor)
    return winner ? `${winner.name} 获胜` : '对战结束'
  }
  return outcome.value === 'victory' ? '战斗胜利' : outcome.value === 'defeat' ? '战斗失败' : '平局'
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
    <h2>
      <img
        v-if="outcome"
        :src="outcome === 'victory' ? victoryFlag : defeatFlag"
        :alt="battleResult"
        class="battle-result__flag"
        :class="`battle-result__flag--${outcome}`"
      />
      <span v-else class="battle-result__neutral">{{ battleResult }}</span>
    </h2>
    <img v-if="outcome === 'defeat'" :src="defeatFlag" class="battle-result__hint" alt="" />
    <img
      v-if="outcome === 'victory'"
      src="../../assets/battle/result/result-team.svg"
      class="battle-result__team"
      alt=""
    />
    <div class="battle-result__actions">
      <button
        class="battle-control seer-glass-surface"
        :disabled="!finishedReport || reportSaved"
        :title="!finishedReport ? '记录不完整，无法保存战报' : undefined"
        @click="saveFinishedReport"
      >
        {{ reportSaved ? '已保存' : '保存战报' }}
      </button>
      <button class="battle-control seer-glass-surface" @click="emit('again')">
        {{ previewEndpoint ? '返回备战' : isLocalBattle ? '再来一局' : '重新匹配' }}
      </button>
      <button v-if="!previewEndpoint || desktopPreview" class="battle-control seer-glass-surface" @click="emit('home')">
        {{ previewEndpoint ? '返回编辑器' : isLocalBattle ? '返回人机对战' : '返回大厅' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* FighterRevenuePanel: 960 × 318, art registered around (485,169). */
.battle-result {
  width: 80%;
  aspect-ratio: 960 / 318;
  position: relative;
  text-align: center;
  border-image: url('../../assets/battle/result/result-back.png') 120 176 88 fill / 60px 88px 44px;
}
.battle-result h2 {
  position: absolute;
  inset: 0;
  margin: 0;
  pointer-events: none;
  color: var(--battle-gold);
  font: 38px/1.3 var(--battle-title);
}
.battle-result__flag,
.battle-result__hint,
.battle-result__team {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
}
.battle-result__flag {
  width: 71.72%;
  top: 1%;
}
.battle-result__hint {
  display: none;
}
.battle-result__team {
  left: 50.5%;
  top: 51%;
  width: 24%;
  transform: translate(-50%, -50%);
}
.battle-shell[data-motion='reduced'] .battle-result__team {
  content: url('../../assets/battle/result/result-team.svg#still');
}
.battle-result__neutral {
  position: absolute;
  inset: 40% 8% auto;
  overflow-wrap: anywhere;
}
.battle-result__actions {
  position: absolute;
  bottom: 3%;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 28px;
}
.battle-result__actions .battle-control {
  min-width: 108px;
  min-height: 36px;
  padding: 4px 14px;
  font: 18px/1.25 var(--battle-title);
  text-shadow: 1px 2px #001224;
  border-radius: 11px;
  --glass-shine: radial-gradient(ellipse 75% 58% at 50% 100%, transparent 98%, #ffffff18 100%, #ffffff5c 170%);
}
.battle-portrait .battle-result {
  width: 98%;
  aspect-ratio: auto;
  height: 296px;
  border-image-width: 45px 66px 33px;
  border-image-outset: 0 31px;
}
.battle-portrait .battle-result h2 {
  font-size: 24px;
}
/* In portrait, resize the title without shrinking the hint on the same image. */
.battle-portrait .battle-result__flag {
  top: 6.5%;
  width: 75%;
  clip-path: inset(0 0 50%);
}
.battle-portrait .battle-result__flag--defeat {
  top: 17.5%;
}
.battle-portrait .battle-result__hint {
  display: block;
  top: 16%;
  width: 100%;
  clip-path: inset(50% 0 0);
}
.battle-portrait .battle-result__team {
  top: 48%;
  width: min(41%, 162px);
}
.battle-portrait .battle-result__actions {
  gap: 14px;
  bottom: 9%;
}
.battle-portrait .battle-result__actions .battle-control {
  min-width: 17%;
  min-height: 27px;
  padding: 2px 6px;
  font-size: 12px;
  border-radius: 9px;
}
.battle-portrait .battle-result__actions .battle-control::before {
  content: '';
  position: absolute;
  inset: -4px 0;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import {
  trainingLimits,
  individualValueSpread,
  scaledIndividualValues,
  resolveEnvironmentMechanics,
} from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { statList, statNames as statChineseMap, type StatKey, type buildStatSteps } from '@/utils/teamBuildComparison'

type Stats = ReturnType<typeof buildStatSteps>
const props = defineProps<{ pet: PetSchemaType; initialStats: Stats; computedStats: Stats }>()
const evs = defineModel<PetSchemaType['evs']>('evs', { required: true })
const ivs = defineModel<PetSchemaType['ivs']>('ivs', { required: true })
const ivMax = defineModel<PetSchemaType['ivMax']>('ivMax')
const gameDataStore = useGameDataStore()
const currentSpecies = computed(() => gameDataStore.getSpecies(props.pet.species))
const { effortTotal: effortBudget, effortStep } = trainingLimits
const effortMax = Math.floor(trainingLimits.effort / effortStep) * effortStep
function resetTraining() {
  evs.value = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
}
function maximizeIVs() {
  const max = individualMax.value
  if (statList.every(stat => displayedIVs.value[stat] === max)) return
  ivMax.value = individualValueSpread(max)
  ivs.value = individualValueSpread(max)
}
const handleEVUpdate = (stat: StatKey, value: number) => {
  const otherEVSum = statList.reduce((sum, key) => (key === stat ? sum : sum + evs.value[key]), 0)
  let maxAllowed = Math.max(0, Math.min(effortMax, effortBudget - otherEVSum))

  maxAllowed = Math.floor(maxAllowed / effortStep) * effortStep

  const roundedValue = Math.round(value / effortStep) * effortStep
  const clampedValue = Math.min(Math.max(0, roundedValue), maxAllowed)

  evs.value = { ...evs.value, [stat]: clampedValue }
}

const statFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6, useGrouping: false })
const individualMax = computed(() => resolveEnvironmentMechanics(gameDataStore.rules).individualValues.max)
const displayedIVs = computed(() =>
  scaledIndividualValues({ ...props.pet, ivs: ivs.value, ivMax: ivMax.value }, individualMax.value),
)
function editIndividualValue(stat: StatKey, value: number) {
  if (value === displayedIVs.value[stat]) return
  const nextIvMax = { ...(ivMax.value ?? individualValueSpread(individualMax.value)), [stat]: individualMax.value }
  ivMax.value = nextIvMax
  ivs.value = { ...ivs.value, [stat]: value }
}

function statDelta(stat: StatKey) {
  const before = props.initialStats[stat]?.total,
    after = props.computedStats[stat]?.total
  return before === undefined || after === undefined ? 0 : after - before
}

// 添加性格修正映射
const getNatureMultiplier = (id: string, stat: StatKey) => gameDataStore.getNature(id)?.multipliers[stat]
</script>
<template>
  <div class="training-stats space-y-3">
    <div class="training-actions flex flex-wrap gap-2">
      <button class="seer-tab" type="button" @click="resetTraining">清空学习力</button>
      <button class="seer-tab seer-tab--gold" type="button" @click="maximizeIVs">资质拉满</button>
    </div>
    <div class="stat-grid seer-stat-grid seer-inset">
      <div class="stat-line stat-title">
        <span>能力</span><span>种族</span><span>学习力</span><span>资质</span><span>最终值</span>
      </div>
      <div v-for="stat in statList" :key="stat" class="stat-card">
        <div class="stat-line">
          <b
            :class="{
              boost: (getNatureMultiplier(pet.nature, stat) ?? 1) > 1,
              drop: (getNatureMultiplier(pet.nature, stat) ?? 1) < 1,
            }"
            >{{ statChineseMap[stat] }}</b
          >
          <span>{{ currentSpecies?.baseStats[stat] ?? '—' }}</span>
          <div class="effort">
            <el-slider
              class="seer-slider"
              tooltip-class="seer-popper-tip"
              :model-value="evs[stat]"
              :aria-label="statChineseMap[stat] + '学习力'"
              :min="0"
              :max="Math.max(effortMax, evs[stat])"
              :step="effortStep"
              @update:model-value="
                value => {
                  if (typeof value === 'number') handleEVUpdate(stat, value)
                }
              "
            />
            <el-input-number
              class="seer-stepper"
              :controls="false"
              size="small"
              :aria-label="statChineseMap[stat] + '学习力数值'"
              :model-value="evs[stat]"
              :min="0"
              :max="effortMax"
              :step="effortStep"
              @update:model-value="
                value => {
                  if (value != null) handleEVUpdate(stat, value)
                }
              "
            />
          </div>
          <el-input-number
            class="seer-stepper"
            :controls="false"
            size="small"
            :aria-label="statChineseMap[stat] + '个体值'"
            :data-team-field="'ivs.' + stat"
            :model-value="displayedIVs[stat]"
            :value-on-clear="displayedIVs[stat]"
            :precision="0"
            :min="0"
            :max="Math.max(displayedIVs[stat], individualMax)"
            @update:model-value="
              value => {
                if (value != null) editIndividualValue(stat, value)
              }
            "
          />
          <div>
            <output :aria-label="statChineseMap[stat] + '最终值'">{{ computedStats[stat]?.total ?? '—' }}</output>
            <small
              v-if="statDelta(stat)"
              class="change"
              :class="statDelta(stat) > 0 ? 'boost' : 'drop'"
              title="相对本次选中时"
              >{{ statDelta(stat) > 0 ? '+' : '' }}{{ statDelta(stat) }}</small
            >
          </div>
        </div>
        <details v-if="computedStats[stat]?.steps" class="mb-2 text-xs">
          <summary :aria-label="statChineseMap[stat] + '计算明细'">计算明细</summary>
          <div>
            学习力折算 ⌊{{ pet.evs[stat] }} ÷ {{ effortStep }}⌋ =
            {{ computedStats[stat]!.steps!.effort }}
          </div>
          <div>
            等级折算 ⌊(2 × {{ currentSpecies?.baseStats[stat] }} + {{ displayedIVs[stat] }} +
            {{ computedStats[stat]!.steps!.effort }}) × {{ pet.level }} ÷ 100⌋ =
            {{ computedStats[stat]!.steps!.scaled }}
          </div>
          <div>
            性格 ({{ computedStats[stat]!.steps!.scaled }} + {{ computedStats[stat]!.steps!.levelBonus }}) ×
            {{ computedStats[stat]!.steps!.natureMultiplier }} =
            {{ statFormat.format(computedStats[stat]!.steps!.afterNature) }}
          </div>
          <div>阶段加成 +{{ computedStats[stat]!.steps!.stageBonus }}</div>
        </details>
      </div>
    </div>
  </div>
</template>
<style scoped>
.training-stats {
  container-type: inline-size;
  min-width: 0;
}
.stat-line {
  display: grid;
  grid-template-columns: 44px 46px minmax(80px, 1fr) 60px 55px;
  gap: 8px;
  align-items: center;
  text-align: center;
  font-size: 13px;
  min-height: 44px;
}
.stat-title {
  padding-inline: 8px;
  color: var(--seer-cyan);
  font: 13px/1.2 var(--seer-title);
}
.stat-card {
  padding: 1px 8px 0;
  border-top: 1px solid #193e51;
}
.stat-card details {
  margin: 0 0 6px 6px;
  color: #a5d6eb;
}
.stat-card summary {
  cursor: pointer;
  width: max-content;
}
.change {
  display: block;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  font-size: 11px;
}
.stat-line output {
  font: 20px/1.1 var(--seer-number);
  color: var(--seer-gold);
}
.stat-card .boost {
  color: var(--seer-green);
}
.stat-card .drop {
  color: var(--seer-red);
}
.stat-line .el-input-number {
  width: 100%;
}
.effort {
  display: grid;
  grid-template-columns: minmax(40px, 1fr) 54px;
  align-items: center;
  gap: 15px;
  padding-left: 8px;
}

@container (max-width: 490px) {
  .stat-line {
    grid-template-columns: 32px 32px minmax(62px, 1fr) 46px 39px;
    gap: 4px;
  }
  .effort {
    grid-template-columns: minmax(28px, 1fr) 42px;
    gap: 7px;
    padding-left: 3px;
  }
  .stat-line output {
    font-size: 16px;
  }
  .stat-line :deep(.el-input__wrapper) {
    padding: 0 3px;
  }
}
@container (max-width: 375px) {
  .stat-line {
    grid-template-columns: 30px 29px minmax(50px, 1fr) 41px 36px;
  }
  .effort {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding: 2px 4px;
  }
  .effort :deep(.el-slider) {
    height: 28px;
  }
  .effort :deep(.el-input-number) {
    width: 100%;
  }
  .stat-card {
    padding-inline: 3px;
  }
  .stat-title {
    font-size: 12px;
    padding-inline: 3px;
  }
}
</style>

<template>
  <div class="bg-slate-50 p-3 text-slate-900 sm:p-4">
    <!-- 桌面端图例 -->
    <div class="hidden md:block mb-8 bg-slate-800 border border-slate-700 rounded-lg p-4 sm:p-6">
      <h2 class="text-lg sm:text-xl font-bold text-white mb-4">
        {{ i18next.t('dex.typeChartDetail.legend', { ns: 'webui' }) }}
      </h2>
      <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-red-500 rounded flex-shrink-0"></div>
          <span class="text-white text-sm"
            >2.0× {{ i18next.t('dex.typeChartDetail.superEffective', { ns: 'webui' }) }}</span
          >
        </div>
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-orange-500 rounded flex-shrink-0"></div>
          <span class="text-white text-sm"
            >1.25× {{ i18next.t('dex.typeChartDetail.effective', { ns: 'webui' }) }}</span
          >
        </div>
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-gray-500 rounded flex-shrink-0"></div>
          <span class="text-white text-sm">1.0× {{ i18next.t('dex.typeChartDetail.effective', { ns: 'webui' }) }}</span>
        </div>
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-blue-500 rounded flex-shrink-0"></div>
          <span class="text-white text-sm"
            >0.75× {{ i18next.t('dex.typeChartDetail.notVeryEffective', { ns: 'webui' }) }}</span
          >
        </div>
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-green-500 rounded flex-shrink-0"></div>
          <span class="text-white text-sm"
            >0.5× {{ i18next.t('dex.typeChartDetail.notVeryEffective', { ns: 'webui' }) }}</span
          >
        </div>
        <div class="flex items-center space-x-2">
          <div class="w-5 h-5 sm:w-6 sm:h-6 bg-black rounded border border-gray-600 flex-shrink-0"></div>
          <span class="text-white text-sm">0× {{ i18next.t('dex.typeChartDetail.noEffect', { ns: 'webui' }) }}</span>
        </div>
      </div>
    </div>

    <div class="space-y-4 md:hidden">
      <div class="flex flex-wrap items-center gap-2">
        <select v-model="viewMode" aria-label="查询方向" class="rounded-md border border-slate-300 bg-white p-2">
          <option value="attack">攻击属性</option>
          <option value="defense">防御属性</option>
        </select>
        <select v-model="selectedElement" aria-label="属性" class="rounded-md border border-slate-300 bg-white p-2">
          <option v-for="element in elements" :key="element" :value="element">{{ getElementName(element) }}</option>
        </select>
      </div>
      <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
        <button
          v-for="target in elements"
          :key="target"
          type="button"
          class="flex flex-col items-center gap-1 rounded-md border border-slate-200 bg-white p-2"
          @click="showEffectivenessDetail(...matchup(target))"
        >
          <ElementIcon :element="target" class="size-6" />
          <span class="text-sm">{{ getElementName(target) }}</span>
          <span class="rounded px-2 font-mono text-sm text-white" :class="getEffectivenessColor(...matchup(target))"
            >{{ getEffectiveness(...matchup(target)) }}×</span
          >
        </button>
      </div>
    </div>

    <!-- 桌面端完整表格 -->
    <div class="hidden md:block bg-slate-800 border border-slate-700 rounded-lg p-6 overflow-x-auto">
      <div class="min-w-max" :style="{ '--columns': elements.length + 1 }">
        <!-- 表头 -->
        <div class="grid chart-row gap-1 mb-2">
          <!-- 左上角空白 -->
          <div class="col-span-1"></div>
          <!-- 防御属性标题 -->
          <div
            v-for="defendingElement in elements"
            :key="`header-${defendingElement}`"
            class="flex items-center justify-center p-2 bg-slate-700/50 rounded text-xs font-medium text-white"
          >
            <ElementIcon :element="defendingElement" class="w-4 h-4" />
          </div>
        </div>

        <!-- 表格内容 -->
        <div v-for="attackingElement in elements" :key="`row-${attackingElement}`" class="grid chart-row gap-1 mb-1">
          <!-- 攻击属性标题 -->
          <div class="flex items-center justify-center p-2 bg-slate-700/50 rounded text-xs font-medium text-white">
            <ElementIcon :element="attackingElement" class="w-4 h-4" />
          </div>

          <!-- 效果值 -->
          <button
            type="button"
            v-for="defendingElement in elements"
            :key="`cell-${attackingElement}-${defendingElement}`"
            :class="[
              'flex items-center justify-center p-2 rounded text-xs font-bold text-white cursor-pointer transition-all hover:scale-105',
              getEffectivenessColor(attackingElement, defendingElement),
            ]"
            :aria-label="getElementName(attackingElement) + ' → ' + getElementName(defendingElement)"
            :title="`${getElementName(attackingElement)} → ${getElementName(defendingElement)}: ${getEffectiveness(attackingElement, defendingElement)}×`"
            @click="showEffectivenessDetail(attackingElement, defendingElement)"
          >
            {{ formatEffectiveness(getEffectiveness(attackingElement, defendingElement)) }}
          </button>
        </div>
      </div>
    </div>

    <!-- 详情弹窗 -->
    <ElDialog
      :model-value="!!selectedEffectiveness"
      @update:model-value="selectedEffectiveness = null"
      :title="i18next.t('dex.typeChartDetail.effectiveness', { ns: 'webui' })"
      width="min(28rem, calc(100vw - 2rem))"
      append-to-body
    >
      <div v-if="selectedEffectiveness" class="space-y-3">
        <div class="flex items-center space-x-3">
          <ElementIcon :element="selectedEffectiveness.attacking" class="w-8 h-8" />
          <span>{{ getElementName(selectedEffectiveness.attacking) }}</span>
          <span class="text-gray-400">→</span>
          <ElementIcon :element="selectedEffectiveness.defending" class="w-8 h-8" />
          <span>{{ getElementName(selectedEffectiveness.defending) }}</span>
        </div>
        <div class="text-center">
          <div
            :class="[
              'inline-block px-4 py-2 rounded-lg text-white font-bold text-lg',
              getEffectivenessColor(selectedEffectiveness.attacking, selectedEffectiveness.defending),
            ]"
          >
            {{ formatEffectiveness(selectedEffectiveness.multiplier) }}×
            {{ i18next.t('dex.typeChartDetail.multiplier', { ns: 'webui' }) }}
          </div>
        </div>
      </div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
import { ElDialog } from 'element-plus'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import { ref, computed, watch } from 'vue'
import { useTranslation } from 'i18next-vue'
import { Element, elementMultiplier } from '@arcadia-eternity/const'
import ElementIcon from '@/components/battle/ElementIcon.vue'

const { i18next } = useTranslation()

// 所有属性列表
const data = useGameDataStore()
const elements = computed(() => data.elementCatalog.elements.map(entry => entry.id))

// 移动端视图模式
const viewMode = ref<'attack' | 'defense'>('attack')

// 移动端选中的属性
const selectedElement = ref<Element>(Element.Fire)
watch(
  elements,
  ids => {
    if (!ids.includes(selectedElement.value)) selectedElement.value = ids[0] ?? ''
  },
  { immediate: true },
)

function matchup(target: Element): [Element, Element] {
  return viewMode.value === 'attack' ? [selectedElement.value, target] : [target, selectedElement.value]
}

// 选中的效果详情
const selectedEffectiveness = ref<{
  attacking: Element
  defending: Element
  multiplier: number
} | null>(null)

// 获取效果值
function getEffectiveness(attacking: Element, defending: Element): number {
  return elementMultiplier(data.elementMultipliers, attacking, defending)
}

// 获取效果颜色
function getEffectivenessColor(attacking: Element, defending: Element): string {
  const effectiveness = getEffectiveness(attacking, defending)

  if (effectiveness === 0) return 'bg-black border border-gray-600'
  if (effectiveness === 0.5) return 'bg-green-500'
  if (effectiveness === 0.75) return 'bg-blue-500'
  if (effectiveness === 1) return 'bg-gray-500'
  if (effectiveness === 1.25) return 'bg-orange-500'
  if (effectiveness === 2) return 'bg-red-500'

  return 'bg-gray-500'
}

// 格式化效果值
function formatEffectiveness(value: number): string {
  if (value === 0) return '0'
  if (value === 0.5) return '½'
  if (value === 0.75) return '¾'
  if (value === 1) return '1'
  if (value === 1.25) return '1¼'
  if (value === 2) return '2'
  return value.toString()
}

// 获取属性名称
function getElementName(element: Element): string {
  return gameplayName('element', element, data.getElement(element)?.name)
}

// 显示效果详情
function showEffectivenessDetail(attacking: Element, defending: Element) {
  selectedEffectiveness.value = {
    attacking,
    defending,
    multiplier: getEffectiveness(attacking, defending),
  }
}
</script>

<style scoped>
.chart-row {
  grid-template-columns: repeat(var(--columns), minmax(2.25rem, 1fr));
}
</style>

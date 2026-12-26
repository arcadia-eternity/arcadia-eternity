<script setup lang="ts">
import { computed } from 'vue'
import MarkIcon from '@/components/MarkIcon.vue'
import ContentDescription from '@/components/ContentDescription'
import type { SkillMarkRelation } from '@/services/skillMarkRelationService'
import i18next from 'i18next'

interface Props {
  markId: string
  relation: SkillMarkRelation
  compact?: boolean
  showDescription?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  compact: true,
  showDescription: false,
})

// 获取印记名称
const markName = computed(() => {
  try {
    return (
      i18next.t(`${props.markId}.name`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
      }) || props.markId
    )
  } catch {
    return props.markId
  }
})

// 获取印记描述
const markDescription = computed(() => {
  if (!props.showDescription) return ''
  try {
    return (
      i18next.t(`${props.markId}.description`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
        defaultValue: '',
      }) || ''
    )
  } catch {
    return ''
  }
})

// 获取关联类型的显示文本
const getRelationTypeText = (relationType: SkillMarkRelation['relationType']): string => {
  const typeMap = {
    adds: '添加',
    removes: '移除',
    modifies: '修改',
    transfers: '转移',
    checks: '检查',
    consumes: '消耗',
    tags: '相关',
    references: '引用',
  }
  return typeMap[relationType] || relationType
}

// 获取关联类型的样式
const getRelationTypeClass = (relationType: SkillMarkRelation['relationType']): string => {
  const classMap = {
    adds: 'bg-green-600/20 border-green-500/50 text-green-300',
    removes: 'bg-red-600/20 border-red-500/50 text-red-300',
    modifies: 'bg-blue-600/20 border-blue-500/50 text-blue-300',
    transfers: 'bg-teal-600/20 border-teal-500/50 text-teal-300',
    checks: 'bg-gray-600/20 border-gray-500/50 text-gray-300',
    consumes: 'bg-orange-600/20 border-orange-500/50 text-orange-300',
    tags: 'bg-purple-600/20 border-purple-500/50 text-purple-300',
    references: 'bg-cyan-600/20 border-cyan-500/50 text-cyan-300',
  }
  return classMap[relationType] || 'bg-gray-600/20 border-gray-500/50 text-gray-300'
}
</script>

<template>
  <div class="text-sm" :class="showDescription ? 'space-y-2' : ''">
    <!-- 印记头部信息 -->
    <div class="flex items-center gap-2">
      <!-- 印记图标 -->
      <div class="flex-shrink-0 w-6 h-6 bg-slate-600/50 rounded flex items-center justify-center overflow-hidden">
        <MarkIcon :mark-id="markId" :size="24" :alt="markName" />
      </div>

      <!-- 印记信息 -->
      <div class="flex items-center gap-2 flex-1 min-w-0">
        <span class="text-white truncate">{{ markName }}</span>
        <span
          class="text-xs px-1.5 py-0.5 rounded border flex-shrink-0"
          :class="getRelationTypeClass(relation.relationType)"
        >
          {{ getRelationTypeText(relation.relationType) }}
        </span>
      </div>
    </div>

    <!-- 印记描述 -->
    <ContentDescription
      v-if="showDescription && markDescription"
      namespace="mark"
      :content-id="markId"
      :fallback="markDescription"
      class="text-xs text-gray-300 leading-relaxed pl-8"
    />
  </div>
</template>

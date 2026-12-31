<script setup lang="ts" generic="TValue extends number | string | boolean">
import { computed } from 'vue'
import type { AttributeModifierInfo } from '@arcadia-eternity/const'
import Tooltip from '../SeerTooltip.vue'
import i18next from 'i18next'
import { analyzeModifierType, getModifierClasses, formatModifierValue, getModifierIcon } from '@/utils/modifierStyles'

interface Props {
  value: TValue
  attributeInfo?: AttributeModifierInfo<TValue>
  format?: (value: NoInfer<TValue>) => string
  showTooltip?: boolean
  size?: 'sm' | 'md' | 'lg'
  inline?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  showTooltip: false,
  size: 'md',
  inline: false,
})

// 判断是否受到 modifier 影响
const isModified = computed(() => {
  return props.attributeInfo?.isModified ?? false
})

// 计算 modifier 效果类型
const modifierType = computed(() => {
  return analyzeModifierType(props.attributeInfo)
})

// 样式类
const valueClasses = computed(() => {
  return getModifierClasses(modifierType.value, props.size, props.inline)
})

// Keep the slot value typed; formatting only affects the default text.
const renderedValue = computed<TValue>(() => {
  return props.attributeInfo?.isModified ? props.attributeInfo.currentValue : props.value
})
const formattedValue = computed(() => (props.format ? props.format(renderedValue.value) : renderedValue.value))

defineSlots<{
  default(props: { value: TValue }): unknown
}>()

// Tooltip 内容
const tooltipContent = computed(() => {
  if (!props.attributeInfo || !isModified.value) return ''

  const lines: string[] = []

  // 基础值和当前值
  lines.push(`${i18next.t('modifier.baseValue', { ns: 'webui' }) || '基础值'}: ${props.attributeInfo.baseValue}`)
  lines.push(`${i18next.t('modifier.currentValue', { ns: 'webui' }) || '当前值'}: ${props.attributeInfo.currentValue}`)

  if (props.attributeInfo.modifiers.length > 0) {
    lines.push('')
    lines.push(`${i18next.t('modifier.activeModifiers', { ns: 'webui' }) || '生效的修改器'}:`)

    props.attributeInfo.modifiers.forEach((modifier, index) => {
      const icon = getModifierIcon(modifier.type)
      const formattedValue = formatModifierValue(modifier)

      lines.push(`${index + 1}. ${icon} ${modifier.id}`)
      lines.push(`   ${i18next.t('modifier.type', { ns: 'webui' }) || '类型'}: ${modifier.type}`)
      lines.push(`   ${i18next.t('modifier.value', { ns: 'webui' }) || '值'}: ${formattedValue}`)
      lines.push(`   ${i18next.t('modifier.priority', { ns: 'webui' }) || '优先级'}: ${modifier.priority}`)

      if (modifier.sourceName || modifier.sourceId) {
        const sourceText = modifier.sourceName || `${modifier.sourceType} (${modifier.sourceId})`
        lines.push(`   ${i18next.t('modifier.source', { ns: 'webui' }) || '来源'}: ${sourceText}`)
      }
    })
  }

  return lines.join('\n')
})
</script>

<template>
  <div :class="props.inline ? 'inline-block' : 'block'">
    <Tooltip v-if="showTooltip && isModified && tooltipContent" position="bottom">
      <template #trigger>
        <span :class="valueClasses">
          <slot :value="renderedValue">{{ formattedValue }}</slot>
        </span>
      </template>
      <strong class="modifier-heading">{{ i18next.t('modifier.title', { ns: 'webui' }) || '修改器信息' }}</strong>
      <div class="whitespace-pre-line break-words leading-relaxed">{{ tooltipContent }}</div>
      <small v-if="attributeInfo?.modifiers?.length" class="modifier-count">
        {{ i18next.t('modifier.totalModifiers', { ns: 'webui' }) || '共' }} {{ attributeInfo.modifiers.length }}
        {{ i18next.t('modifier.modifiersCount', { ns: 'webui' }) || '个修改器' }}
      </small>
    </Tooltip>

    <span v-else :class="valueClasses">
      <slot :value="renderedValue">{{ formattedValue }}</slot>
    </span>
  </div>
</template>

<style scoped>
.modifier-heading {
  color: var(--seer-light);
  font: 16px/1.5 var(--seer-title);
}
.modifier-count {
  display: block;
  color: var(--seer-sub);
}
</style>

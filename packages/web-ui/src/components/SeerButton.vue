<script setup lang="ts">
import { Loading } from '@element-plus/icons-vue'

defineProps<{
  variant?: 'outline' | 'clear' | 'reflect' | 'glass' | 'amber'
  tone?: 'gold' | 'cyan'
  size?: 'small' | 'default' | 'large'
  disabled?: boolean
  loading?: boolean
  nativeType?: 'button' | 'submit' | 'reset'
}>()
</script>

<template>
  <button
    v-if="variant"
    :type="nativeType ?? 'button'"
    :class="variant === 'glass' ? 'seer-glass' : [
      'seer-btn',
      variant !== 'outline' && 'seer-btn--' + variant,
      tone === 'gold' && 'seer-btn--gold',
    ]"
    :data-size="size"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <slot v-if="loading" name="loading"><Loading class="is-loading" width="1em" /></slot>
    <slot v-else name="icon" />
    <slot />
  </button>
  <ElButton
    v-else
    class="seer-action"
    :size="size"
    :disabled="disabled"
    :loading="loading"
    :native-type="nativeType"
    v-bind="tone === 'gold' ? { type: 'primary' } : {}"
  >
    <template v-if="$slots.icon" #icon><slot name="icon" /></template>
    <template v-if="$slots.loading" #loading><slot name="loading" /></template>
    <slot v-if="$slots.default" />
  </ElButton>
</template>

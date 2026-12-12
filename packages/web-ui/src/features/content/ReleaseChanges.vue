<script setup lang="ts">
import type { DependencyPreview } from './environmentUpdates'

defineProps<{ plan: DependencyPreview; packageName: string }>()
</script>

<template>
  <ul class="release-changes">
    <li v-for="change in plan.changes.filter(item => item.name !== packageName)" :key="change.name">
      <span>{{ change.name }}</span>
      <span>{{ change.before ?? '新增' }} → {{ change.after ?? '移除' }}</span>
    </li>
    <li v-for="rule in plan.rules" :key="'rules/' + rule.name">
      <span>{{ rule.name === 'mechanics.individualValues.max' ? '单项资质上限' : '规则 · ' + rule.name }}</span>
      <span>{{ rule.before ?? '新增' }} → {{ rule.after ?? '移除' }}</span>
    </li>
  </ul>
</template>

<style scoped>
.release-changes {
  padding: 0;
  list-style: none;
  max-height: 52vh;
  overflow: auto;
}
.release-changes li {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;
  padding-block: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
</style>

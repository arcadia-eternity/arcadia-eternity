<script setup lang="ts">
import { ElEmpty } from 'element-plus'
import EnvironmentPackageRow from './EnvironmentPackageRow.vue'
import EnvironmentPackagePreview from './EnvironmentPackagePreview.vue'
import type { PackagePreview } from './environmentPackagePreview'

defineProps<{
  id: string
  packages: { name: string; version: string; preview?: PackagePreview }[]
  loading: boolean
  error: boolean
}>()
</script>
<template>
  <h4>环境内的内容包</h4>
  <p v-if="loading" class="preview-status" role="status">正在读取内容预览…</p>
  <p v-else-if="error" class="preview-status" role="status">无法读取内容预览</p>
  <EnvironmentPackageRow
    v-for="(pkg, index) in packages"
    :key="JSON.stringify([id, pkg.name, pkg.version, index])"
    :name="pkg.name"
    :version="pkg.version"
  >
    <template v-if="pkg.preview" #default>
      <EnvironmentPackagePreview :preview="pkg.preview" />
    </template>
    <template v-if="$slots.actions" #actions><slot name="actions" :pkg="pkg" /></template>
  </EnvironmentPackageRow>
  <ElEmpty v-if="!packages.length" :image-size="48" description="暂无内容包" />
  <details class="environment-identifier">
    <summary>环境标识</summary>
    <code>{{ id }}</code>
  </details>
</template>
<style scoped>
h4 {
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 8px;
}
.preview-status {
  color: var(--el-text-color-secondary);
  font-size: 13px;
  margin: 8px 0;
}
.environment-identifier {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
summary {
  cursor: pointer;
}
code {
  display: block;
  margin-top: 8px;
  overflow-wrap: anywhere;
}
</style>

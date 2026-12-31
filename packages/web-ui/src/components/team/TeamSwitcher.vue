<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { seerSelect } from '@/components/seerSelect'
import { computed } from 'vue'
import { Delete, CopyDocument, EditPen, Plus } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePetStorageStore } from '@/stores/petStorage'
const storage = usePetStorageStore()
const selected = computed(() => storage.teams[storage.currentTeamIndex])
async function manage(op: 'create' | 'rename' | 'delete' | 'copy') {
  const team = selected.value
  try {
    let saved: boolean
    if (op === 'delete') {
      await ElMessageBox.confirm('删除「' + team.name + '」？精灵会保留在仓库。', '删除队伍', {
        type: 'warning',
        confirmButtonText: '删除队伍',
        cancelButtonText: '取消',
      })
      if (selected.value.id !== team.id) return
      saved = storage.deleteTeam(storage.currentTeamIndex)
    } else if (op === 'copy') saved = storage.copyTeam(storage.currentTeamIndex)
    else {
      const { value } = await ElMessageBox.prompt('队伍名称', op === 'create' ? '新建队伍' : '重命名队伍', {
        inputValue: op === 'create' ? '队伍 ' + (storage.teams.length + 1) : team.name,
        inputValidator: (text: string) => (!!text?.trim() && text.trim().length <= 64) || '请输入 1–64 个字符',
        confirmButtonText: op === 'create' ? '新建' : '保存',
        cancelButtonText: '取消',
      })
      if (selected.value.id !== team.id) return
      saved =
        op === 'create'
          ? storage.createNewTeam(value.trim(), team.ruleSetId, false)
          : storage.renameTeam(storage.currentTeamIndex, value.trim())
      if (saved && op === 'create' && team.environmentPreference)
        storage.setEnvironmentPreference(storage.currentTeamIndex, team.environmentPreference)
    }
    if (!saved) ElMessage.error('队伍保存失败')
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error('队伍操作失败')
  }
}
</script>
<template>
  <div class="switcher" :inert="!storage.canEdit">
    <el-select
      v-bind="seerSelect"
      aria-label="切换队伍"
      filterable
      :model-value="storage.currentTeamIndex"
      @change="index => storage.switchTeam(index)"
    >
      <el-option v-for="(team, index) in storage.teams" :key="team.id" :value="index" :label="team.name"
        >{{ team.name }} · {{ team.memberIds.length }} 只</el-option
      >
    </el-select>
    <SeerButton text :icon="Plus" title="新建队伍" aria-label="新建队伍" @click="manage('create')" />
    <SeerButton text :icon="CopyDocument" title="复制队伍" aria-label="复制队伍" @click="manage('copy')" />
    <SeerButton text :icon="EditPen" title="重命名队伍" aria-label="重命名队伍" @click="manage('rename')" />
    <SeerButton
      text
      :icon="Delete"
      title="删除队伍"
      aria-label="删除队伍"
      :disabled="storage.teams.length < 2"
      @click="manage('delete')"
    />
  </div>
</template>
<style scoped>
.switcher {
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  min-width: 0;
}
.switcher .el-select {
  width: clamp(130px, 16vw, 260px);
  min-width: 0;
}
.switcher .el-button {
  margin: 0;
  padding: 7px;
}
</style>

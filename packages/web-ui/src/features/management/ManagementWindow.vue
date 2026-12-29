<script setup lang="ts">
import { ElButton } from 'element-plus'
import { useRouter } from 'vue-router'
const router = useRouter()
async function returnToMain() {
  // Let the environment editor confirm unsaved changes before asking the host to close.
  if (router.currentRoute.value.name === 'Environments' && (await router.replace('/management?target=server'))) return
  await window.arcadiaRemotePlay?.close()
}
</script>

<template>
  <div class="flex h-screen flex-col">
    <nav class="flex items-center gap-4 bg-slate-900 px-6 py-3 text-white" aria-label="远程管理">
      <RouterLink to="/management?target=server" class="text-white">管理后台</RouterLink>
      <ElButton class="ml-auto" @click="returnToMain">返回主窗口</ElButton>
    </nav>
    <main class="min-h-0 flex-1 overflow-auto">
      <RouterView v-slot="{ Component }">
        <component :is="Component" management-window />
      </RouterView>
    </main>
  </div>
</template>

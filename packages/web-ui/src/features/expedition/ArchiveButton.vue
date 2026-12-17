<script setup lang="ts">
import { ref, nextTick } from 'vue'
import type { ExpeditionContent, Profile } from '@arcadia-eternity/expedition'
import { Collection, ArrowLeft } from '@element-plus/icons-vue'
import ArchiveGuide from './ArchiveGuide.vue'
import ArchiveRecords from './ArchiveRecords.vue'
defineProps<{ content: ExpeditionContent; profile: Profile; compact?: boolean }>()
const visible = ref(false)
const history = ref(false)
const dialog = ref<HTMLDialogElement>()
async function open() {
  history.value = false
  visible.value = true
  await nextTick()
  dialog.value?.showModal()
}
</script>
<template>
  <button
    class="archive-open"
    :class="{ compact, 'camp-guide': !compact }"
    aria-haspopup="dialog"
    aria-label="远征图鉴"
    @click="open"
  >
    <Collection aria-hidden="true" /><span v-if="!compact">图鉴与历程</span>
  </button>
  <Teleport to="body">
    <dialog
      v-if="visible"
      ref="dialog"
      class="battle-theme field-book"
      aria-label="远征图鉴与历程"
      @close="visible = false"
    >
      <header>
        <button aria-label="关闭图鉴" @click="dialog?.close()"><ArrowLeft />返回</button>
        <nav aria-label="远征记录">
          <button :aria-pressed="!history" @click="history = false">精灵图鉴</button>
          <button :aria-pressed="history" @click="history = true">远征历程</button>
        </nav>
      </header>
      <ArchiveGuide v-show="!history" :profile="profile" :content="content" />
      <ArchiveRecords v-if="history" :profile="profile" :content="content" />
    </dialog>
  </Teleport>
</template>
<style scoped>
.archive-open {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}
.archive-open.compact {
  width: 44px;
  padding: 0;
}
.archive-open svg {
  width: 1.2em;
  height: 1.2em;
}
</style>
<style src="./archive.css"></style>

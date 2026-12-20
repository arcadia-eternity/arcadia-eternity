<script setup lang="ts">
import { archiveMusic } from './voyageAudio'
import { ref, nextTick, inject, watchEffect } from 'vue'
import type { ExpeditionContent, Profile, Run } from '@arcadia-eternity/expedition'
import { Collection, ArrowLeft } from '@element-plus/icons-vue'
import ArchiveGuide from './ArchiveGuide.vue'
import ArchiveRecords from './ArchiveRecords.vue'
import ArchiveItems from './ArchiveItems.vue'
import { expeditionDeveloperMode } from './expeditionConsole'
defineProps<{ content: ExpeditionContent; profile: Profile; run?: Run | null; compact?: boolean }>()
const visible = ref(false)
const reviewing = inject(archiveMusic, undefined)
watchEffect(cleanup => {
  if (!reviewing || !visible.value) return
  reviewing.value = true
  cleanup(() => {
    reviewing.value = false
  })
})
const tab = ref<'species' | 'items' | 'history'>('species')
const developerMode = inject(expeditionDeveloperMode, false)
const dialog = ref<HTMLDialogElement>()
async function open() {
  tab.value = 'species'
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
          <button :aria-pressed="tab === 'species'" @click="tab = 'species'">精灵图鉴</button>
          <button :aria-pressed="tab === 'items'" @click="tab = 'items'">道具图鉴</button>
          <button :aria-pressed="tab === 'history'" @click="tab = 'history'">远征历程</button>
        </nav>
      </header>
      <ArchiveGuide v-show="tab === 'species'" :profile="profile" :content="content" />
      <ArchiveItems
        v-if="tab === 'items'"
        :profile="profile"
        :content="content"
        :run="run"
        :developer-mode="developerMode"
      />
      <ArchiveRecords v-if="tab === 'history'" :profile="profile" :content="content" />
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

<script setup lang="ts">
import './archive.css'
import { archiveMusic } from './voyageAudio'
import { battleTooltipPortalKey } from '@/symbol/battleTooltip'
import { ref, nextTick, inject, provide, watchEffect } from 'vue'
import type { ExpeditionContent, Profile, Run } from '@arcadia-eternity/expedition'
import StatisticsPage from './StatisticsPage.vue'
import { Histogram, Collection, ArrowLeft } from '@element-plus/icons-vue'
import ExpeditionTypeChart from './ExpeditionTypeChart.vue'
import ArchiveGuide from './ArchiveGuide.vue'
import ArchiveItems from './ArchiveItems.vue'
import { expeditionDeveloperMode } from './expeditionConsole'
const props = defineProps<{
  statistics?: boolean
  attempts?: number
  content: ExpeditionContent
  profile: Profile
  run?: Run | null
  compact?: boolean
}>()
const visible = ref(false)
const reviewing = inject(archiveMusic, undefined)
watchEffect(cleanup => {
  if (!reviewing || !visible.value) return
  reviewing.value = true
  cleanup(() => {
    reviewing.value = false
  })
})
const tab = ref<'species' | 'items' | 'chart'>('species')
const developerMode = inject(expeditionDeveloperMode, false)
const dialog = ref<HTMLDialogElement | null>(null)
provide(battleTooltipPortalKey, { container: dialog, scale: ref(1), toggleOnTap: true })
async function open() {
  tab.value = 'species'
  visible.value = true
  await nextTick()
  dialog.value?.showModal()
}
</script>
<template>
  <button
    class="archive-open seer-glass exp-action"
    :class="{ compact, 'camp-guide': !compact }"
    aria-haspopup="dialog"
    :aria-label="statistics ? '远征统计' : '远征图鉴'"
    @click="open"
  >
    <Histogram v-if="statistics" aria-hidden="true" /><Collection v-else aria-hidden="true" /><span v-if="!compact">{{
      statistics ? '远征统计' : '远征图鉴'
    }}</span>
  </button>
  <Teleport to="body">
    <dialog
      v-if="visible"
      ref="dialog"
      class="battle-theme field-book"
      :aria-label="statistics ? '远征统计' : '远征图鉴'"
      @close="visible = false"
    >
      <StatisticsPage
        v-if="statistics"
        :profile="props.profile"
        :run="run"
        :attempts="attempts"
        :content="content"
        @close="dialog?.close()"
      />
      <template v-else>
        <header class="book-head">
          <button class="seer-btn seer-btn--clear" aria-label="关闭图鉴" @click="dialog?.close()">
            <ArrowLeft />返回
          </button>
          <nav aria-label="远征记录">
            <button class="seer-tab" :aria-pressed="tab === 'species'" @click="tab = 'species'">精灵图鉴</button>
            <button class="seer-tab" :aria-pressed="tab === 'items'" @click="tab = 'items'">道具图鉴</button>
            <button class="seer-tab" :aria-pressed="tab === 'chart'" @click="tab = 'chart'">属性克制表</button>
          </nav>
        </header>
        <ExpeditionTypeChart v-if="tab === 'chart'" />
        <ArchiveGuide v-show="tab === 'species'" :profile="profile" :content="content" />
        <ArchiveItems
          v-if="tab === 'items'"
          :profile="profile"
          :content="content"
          :run="run"
          :developer-mode="developerMode"
        />
      </template>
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
  padding-block: 0;
}
.archive-open svg {
  width: 1.2em;
  height: 1.2em;
}
</style>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, useId } from 'vue'
import { WORKSHOP_COVER_FILE } from '@arcadia-eternity/pack-loader/workshop'
import type { AuthorCoverRequest, AuthorCoverState } from '@/types/authorCover'
import { authorCall } from './types'

const props = defineProps<{ project: string; disabled: boolean }>()
const title = useId()
const state = ref<AuthorCoverState>({ preview: null })
const busy = ref(false)
const error = ref('')
const readError = ref('')
let unsubscribe: (() => void) | undefined
let readQueued = false
let disposed = false

async function update(operation: AuthorCoverRequest['operation']) {
  if (busy.value) {
    if (operation === 'read') readQueued = true
    return
  }
  busy.value = true
  if (operation !== 'read') error.value = ''
  try {
    const request: AuthorCoverRequest = { action: 'workshop-cover', id: props.project, operation }
    const next = await authorCall<AuthorCoverState | null>({ ...request })
    if (next) {
      state.value = next
      readError.value = ''
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    if (operation === 'read') {
      readError.value = message
      if (cause instanceof Error && 'code' in cause && cause.code === 'WORKSHOP_COVER_CASE_CONFLICT')
        state.value = { ...state.value, invalid: undefined, preview: null }
    } else error.value = message
  } finally {
    busy.value = false
    if (readQueued && !disposed) {
      readQueued = false
      void update('read')
    }
  }
}

onMounted(() => {
  void update('read')
  unsubscribe = window.arcadiaDesktop?.onAuthorChanged?.(event => {
    if (event.id === props.project && (event.file?.toLowerCase() === WORKSHOP_COVER_FILE || event.type === 'rescan'))
      void update('read')
  })
})
onUnmounted(() => {
  disposed = true
  unsubscribe?.()
})
</script>

<template>
  <section :aria-labelledby="title">
    <div class="tools">
      <h3 :id="title">工坊封面</h3>
      <button type="button" :disabled="disabled || busy || !!state.mutationUnavailable" @click="update('select')">
        {{ state.preview || state.invalid ? '替换封面' : '选择封面' }}
      </button>
      <button
        v-if="state.preview || state.invalid"
        type="button"
        :disabled="disabled || busy || !!state.mutationUnavailable"
        @click="update('remove')"
      >
        移除封面
      </button>
    </div>
    <img v-if="state.preview" :src="state.preview" alt="工坊封面预览" />
    <p v-if="error || readError || state.invalid" role="alert">{{ error || readError || '当前封面无效' }}</p>
    <p v-if="state.mutationUnavailable">{{ state.mutationUnavailable }}</p>
  </section>
</template>

<style scoped>
img {
  display: block;
  width: auto;
  height: auto;
  max-width: min(100%, 320px);
  max-height: 180px;
  margin-top: 8px;
  border-radius: 6px;
}
[role='alert'] {
  color: var(--author-danger);
}
</style>

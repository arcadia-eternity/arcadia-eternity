<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import type { ExpeditionHost } from './host'
import { startEncounter } from '@arcadia-eternity/expedition'
import Fighter from './Fighter.vue'

const props = defineProps<{ host: ExpeditionHost; exitLabel?: string }>()
defineEmits<{ exit: [] }>()
type Session = Awaited<ReturnType<typeof startEncounter>>
type View = Session['initial']
let session: Session | undefined
let controller: AbortController | undefined
const view = shallowRef<View>()
const busy = ref(false)
const failed = ref(false)
let pending: ReturnType<ExpeditionHost['prepare']> | undefined
onMounted(() => {
  controller = new AbortController()
  pending = props.host.prepare(controller.signal)
  // Start is still explicit. Keep failures for the retry path without an unhandled rejection.
  void pending.catch(() => {})
})
function leave() {
  pending = undefined
  controller?.abort()
  controller = undefined
  session = undefined
  view.value = undefined
  busy.value = false
  failed.value = false
}
onBeforeUnmount(leave)
async function run(operation: (signal: AbortSignal) => Promise<View>) {
  if (busy.value) return
  controller ??= new AbortController()
  const { signal } = controller
  busy.value = true
  try {
    const next = await operation(signal)
    if (!signal.aborted) view.value = next
  } catch (error) {
    if (!signal.aborted) {
      console.error('Expedition battle failed', error)
      leave()
      failed.value = true
    }
  } finally {
    if (!signal.aborted) busy.value = false
  }
}
function start() {
  if (!pending) leave()
  void run(async signal => {
    const preparation = pending ?? props.host.prepare(signal)
    pending = undefined
    const current = await startEncounter(await preparation, signal)
    signal.throwIfAborted()
    session = current
    return current.initial
  })
}
function submit(screen: View, action: View['choices'][number]['selection']) {
  const active = session
  const window = screen.window
  if (active && window && action && screen === view.value) void run(() => active.submit(action, window))
}
</script>
<template>
  <section class="expedition" aria-label="阿卡迪亚远征">
    <button
      v-if="view || busy || failed || exitLabel"
      type="button"
      class="back"
      @click="view || busy || failed ? leave() : $emit('exit')"
    >
      <span aria-hidden="true">‹</span> {{ view || busy || failed ? '返回' : exitLabel }}
    </button>
    <div v-if="!view" class="cover">
      <div class="title">
        <svg viewBox="0 0 150 98" aria-hidden="true">
          <g fill="none" stroke="currentColor">
            <circle cx="75" cy="49" r="34" />
            <circle cx="75" cy="49" r="29" stroke-dasharray="1 4" />
            <path d="M0 49H150M51 25l48 48m0-48L51 73" opacity=".65" />
          </g>
          <path fill="currentColor" d="M75 0l8 40 42 9-42 8-8 41-8-41-42-8 42-9z" />
          <path fill="#16445a" d="M75 14v35h-36l31-6zm0 35h36l-31 5-5 30z" />
        </svg>
        <h1>阿卡迪亚<span>远征</span></h1>
        <p lang="en">ARCADIA EXPEDITION</p>
      </div>
      <div class="launch">
        <p v-if="failed" role="alert">无法启动对战，请重试</p>
        <button type="button" class="primary" :disabled="busy" @click="start">
          {{ busy ? '准备中…' : failed ? '重试' : '开始远征' }} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
    <div v-else class="arena">
      <div class="turn" aria-live="polite">{{ view.result || '第 ' + view.turn + ' 回合' }}</div>
      <div class="field">
        <div v-for="({ pet, rage, art }, i) in view.sides" :key="pet.id" class="side">
          <div class="status">
            <div>
              <strong>{{ pet.name }}</strong><small>Lv.{{ pet.level }}</small>
            </div>
            <div class="track"><i :style="{ width: (pet.currentHp / pet.maxHp) * 100 + '%' }" /></div>
            <div>
              <span>{{ pet.currentHp }} / {{ pet.maxHp }}</span
              ><b>怒气 {{ rage }}</b>
            </div>
          </div>
          <Fighter :host="host" :art="art" :name="pet.name" :reverse="!!i" :moves="view.moves" :pet-id="pet.id" />
        </div>
      </div>
      <div class="dock">
        <div class="events" aria-live="polite">
          <span v-for="(move, index) in view.moves" :key="index"
            >{{ view.sides.find(side => side.pet.id === move.user)?.pet.name }} · {{ move.name }}</span
          >
        </div>
        <button v-if="view.result" class="primary" type="button" @click="start">再来一次</button>
        <div v-else class="choices">
          <button
            v-for="skill in view.choices"
            :key="skill.name"
            type="button"
            :disabled="busy || !skill.selection"
            @click="submit(view, skill.selection)"
          >
            <strong>{{ skill.name }}</strong><small>威力 {{ skill.power }}　怒气 {{ skill.rage }}</small>
          </button>
          <button v-if="view.pass" type="button" :disabled="busy" @click="submit(view, view.pass)">待机</button>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped src="./expedition.css"></style>

<script setup lang="ts">
import { onUnmounted, ref, shallowRef, watch } from 'vue'
import { nanoid } from 'nanoid'
import { advanceExhibition, arenaBoard, exhibitionRound, type Journey, type Run } from '@arcadia-eternity/expedition'
import { traceError } from '@/services/diagnostics'
import GameSettings from '@/components/battle/GameSettings.vue'
import type { ExpeditionEnvironment } from './environment'
import { exhibitionOpen, newLedger, recordShow, type ExhibitionHistory } from './exhibition'
import ArenaDesk from './ArenaDesk.vue'
import ArenaTicket from './ArenaTicket.vue'
import ExpeditionBattle from './ExpeditionBattle.vue'

const props = defineProps<{ environment: ExpeditionEnvironment; open: boolean; history: ExhibitionHistory }>()
const emit = defineEmits<{ back: []; run: [run: Run | undefined] }>()
const { content } = props.environment
const ledger = ref(newLedger())
const round = ref(1)
function draw(previous?: Journey) {
  return exhibitionRound(content, nanoid(), previous, props.history.rotation)
}
const show = shallowRef(draw())
const receipt = ref(false)
const failed = ref(false)
let beforeFight: Journey | undefined
watch(show, current => emit('run', current.run), { immediate: true })
onUnmounted(() => emit('run', undefined))

function choose(action: string) {
  if (action === 'leave') return emit('back')
  if (!props.open || !exhibitionOpen(Date.now())) return
  failed.value = false
  if (action === 'again') {
    show.value = draw(show.value)
    round.value++
    return
  }
  const next = advanceExhibition(content, show.value, action)
  if (action === 'next' || action === 'skip') props.history.offer(arenaBoard(next.run).id)
  if (next.run.phase.kind === 'battle') beforeFight = show.value
  show.value = next
}
function settle(result: Journey) {
  const board = arenaBoard(result.run)
  props.history.record(result.run.arena!)
  const name = board.title ?? board.red.name + ' 对 ' + board.blue.name
  ledger.value = recordShow(ledger.value, name, board.result!.outcome, result.run.coins)
  beforeFight = undefined
  show.value = result
}
function recover(reason?: unknown) {
  if (reason) traceError('exhibition', reason)
  if (beforeFight) show.value = beforeFight
  beforeFight = undefined
  failed.value = true
}
</script>

<template>
  <ExpeditionBattle
    v-if="show.run.phase.kind === 'battle'"
    :environment="environment"
    :initial="{ campaign: show }"
    @exhibition-result="settle"
    @error="recover"
    @reload="recover"
  />
  <section v-else-if="open || show.run.arena?.result" class="exp-interlude">
    <ArenaDesk
      :run="show.run"
      :busy="false"
      :series="round"
      :closed="!open"
      :album="open ? history : undefined"
      @choose="choose"
    >
      <template #receipt>
        <span v-if="failed" role="alert">比赛中断，筹码已退回。</span>
        <button v-if="ledger.rounds" type="button" @click="receipt = true">晒战绩</button>
        <GameSettings />
      </template>
    </ArenaDesk>
  </section>
  <section v-else class="voyage-center">
    <h2>本次公演已结束</h2>
    <button v-if="ledger.rounds" @click="receipt = true">晒战绩</button>
    <button @click="emit('back')">返回营地</button>
  </section>
  <ArenaTicket v-if="receipt" :ledger="ledger" @close="receipt = false" />
</template>

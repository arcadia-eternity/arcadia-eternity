<script setup lang="ts">
import { computed, ref } from 'vue'
import { marketWindow, type Journey, type ExpeditionContent } from '@arcadia-eternity/expedition'
import { rewardName, targetName, skillChanges } from './labels'
const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const market = computed(() => marketWindow(props.content, props.current))
const state = computed(() => market.value.actions.checkpoint.state)
const board = computed(() => {
  const phase = state.value.run.phase
  if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing reward board')
  return phase.offers
})
const shop = ref(false)
const selected = ref('')
const supplies = props.content.rewards.items.filter(d => d.supplyPrice !== undefined).map(d => d.id)
function source(key: string) {
  return !shop.value ? 'free' : supplies.includes(key) ? 'supply' : 'shop'
}
const items = computed(() => (shop.value ? [...new Set([...board.value.shelf, ...supplies])] : board.value.free))
function targets(key: string) {
  return market.value.targets(state.value, key)
}
const item = props.content.rewards.item
function name(key: string) {
  return item(key).title ?? rewardName(key)
}
function detail(key: string, target: string) {
  return skillChanges(state.value.run, item(key), target) || item(key).detail
}
function action(key: string, target: string) {
  const m = market.value
  const from = source(key)
  return from === 'free' ? m.take(key, target) : m.buy(key, target, from)
}
function available(key: string, target: string) {
  return market.value.actions.canExecute(action(key, target))
}
function execute(input: Parameters<typeof market.value.actions.execute>[0]) {
  const { actions } = market.value
  if (!actions.canExecute(input)) return
  actions.execute(input)
  selected.value = ''
  emit('change', actions.checkpoint.state)
}
function choose(key: string) {
  const options = targets(key)
  if (options.length === 1) execute(action(key, options[0]))
  else selected.value = key
}
function toggleShop() {
  shop.value = !shop.value
  selected.value = ''
}
</script>
<template>
  <div class="exp-dock">
    <header>
      <h2>{{ shop ? '补给商店' : '战后奖励' }}</h2>
      <strong>{{ state.run.coins }} 赛尔豆</strong>
      <button @click="toggleShop">
        {{ shop ? '返回奖励' : '商店' }}
      </button>
    </header>
    <div v-if="selected" class="exp-options">
      <button @click="selected = ''">取消</button>{{ name(selected) }}
      <button
        v-for="target in targets(selected)"
        :key="target"
        :disabled="!available(selected, target)"
        @click="execute(action(selected, target))"
      >
        {{ targetName(state.run, target) }}<small v-if="item(selected).gem">{{ detail(selected, target) }}</small>
      </button>
    </div>
    <div v-else class="exp-options spoils">
      <button
        v-for="key in items"
        :key="key"
        :class="content.rewards.item(key).rarity"
        :disabled="!targets(key).some(t => available(key, t))"
        @click="choose(key)"
      >
        <span>{{ name(key) }}</span>
        <template v-if="targets(key).length === 1">
          <small>{{ targetName(state.run, targets(key)[0]) }}</small>
          <small v-if="item(key).gem">{{ detail(key, targets(key)[0]) }}</small>
        </template>
        <template v-else-if="board.choices?.[key]">
          <small>{{ targetName(state.run, targets(key)[0].split('/')[0]) }} · {{ targets(key).length }} 招可选</small>
          <small>{{ item(key).detail }}</small>
        </template>
        <strong v-if="shop">{{
          board.sold.includes(key) ? '售罄' : market.price(state, key, source(key) === 'supply') + ' 赛尔豆'
        }}</strong>
      </button>
    </div>
    <footer v-if="!shop && !selected">
      <button :disabled="!market.actions.canExecute(market.reroll())" @click="execute(market.reroll())">
        重抽 · {{ market.rerollPrice(state) }} 赛尔豆
      </button>
      <button @click="execute(market.pass())">跳过奖励</button>
    </footer>
  </div>
</template>

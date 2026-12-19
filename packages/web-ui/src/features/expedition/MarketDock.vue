<script setup lang="ts">
import ExpeditionImage from './ExpeditionImage.vue'
import { expeditionArt } from './expeditionArt'
import { useMediaImage } from '@/composition/useMediaImage'
import { computed, onBeforeUnmount, ref, watch, type Component } from 'vue'
import {
  FirstAidKit,
  MagicStick,
  Medal,
  TrendCharts,
  Coin,
  Stamp,
  Present,
  ShoppingBag,
  Refresh,
} from '@element-plus/icons-vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
import { itemArt } from './itemArt'
import { statList } from '@/utils/teamBuildComparison'
import VictoryNews from './VictoryNews.vue'
import CapsuleArt from './CapsuleArt.vue'
import {
  marketWindow,
  capsuleChoices,
  type Capsule,
  type Journey,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { emblemName, rewardName, targetName, skillChanges } from './labels'
const props = defineProps<{ content: ExpeditionContent; current: Journey; shop?: boolean }>()
const emit = defineEmits<{ change: [next: Journey]; openClue: [] }>()
const market = computed(() => marketWindow(props.content, props.current))
const state = computed(() => market.value.actions.checkpoint.state)
const board = computed(() => {
  const phase = state.value.run.phase
  if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing reward board')
  return phase.offers
})
const selected = ref('')
const selectedArt = computed(() => itemArt[selected.value])
const preserving = ref<'shengcai' | 'reroll'>()
const counterPreview = ref<(typeof market.value.shops)[number]['key']>()
const preview = computed(() => market.value.shops.find(offer => offer.key === counterPreview.value))
const canKeepAndReroll = computed(() =>
  board.value.free.some(key => market.value.actions.canExecute(market.value.keepAndReroll(key))),
)
function keepAction(key: string) {
  return preserving.value === 'reroll' ? market.value.keepAndReroll(key) : market.value.preserve(key)
}
const repainting = ref(false)
const canRedraw = computed(() => board.value.free.some(k => market.value.actions.canExecute(market.value.redraw(k))))
const canPreserve = computed(() =>
  board.value.free.some(key => market.value.actions.canExecute(market.value.preserve(key))),
)
const supplies = props.content.rewards.items.filter(d => d.supplyPrice !== undefined).map(d => d.id)
function source(key: string) {
  return !props.shop ? 'free' : supplies.includes(key) ? 'supply' : 'shop'
}
const items = computed(() => (props.shop ? [...new Set([...board.value.shelf, ...supplies])] : board.value.free))
function targets(key: string) {
  return market.value.targets(state.value, key)
}
const item = props.content.rewards.item
function name(key: string, promoted = board.value.choices?.[key] && item(key).bind?.mode === 'single') {
  const d = item(key)
  if (d.nature) return '性格药剂 · ' + gameplayName('nature', d.nature, data.getNature(d.nature)?.name)
  return (promoted ? (props.shop ? '共鸣 · 原价定向' : '共鸣 · 定向') : '') + (d.title ?? rewardName(key))
}
function detail(key: string, target: string) {
  const reward = item(key)
  const gem = reward.partnerGem
  if (gem) {
    const member = recipient(target)!
    const n = (member.partnerGems?.[gem.id] ?? 0) + Number(!board.value.sold.includes(key))
    return (n > 1 ? '共 ' + n + ' 颗，' : '') + gem.describe(member, n)
  }
  const m = recipient(target)
  const specific = m && reward.gem?.detailFor?.(m, target.slice(target.indexOf('/') + 1), state.value.run)
  return specific || skillChanges(state.value.run, reward, target) || reward.detail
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
  counterPreview.value = undefined
  emit('change', actions.checkpoint.state)
}
function choose(key: string) {
  if (repainting.value) {
    repainting.value = false
    return execute(market.value.redraw(key))
  }
  if (preserving.value) {
    const input = keepAction(key)
    preserving.value = undefined
    return execute(input)
  }
  const options = targets(key)
  if (options.length === 1) execute(action(key, options[0]))
  else selected.value = key
}
const data = useGameDataStore()
const rarity = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', mythic: '神话' }
const symbols: Record<string, Component> = {
  medicine: FirstAidKit,
  relic: Medal,
  training: TrendCharts,
  gem: MagicStick,
  money: Coin,
  emblem: Stamp,
}
const capsules = new Map<string, Capsule>(capsuleChoices.map(c => ['capsule.' + c.key, c.key] as const))
const marks = new Set(props.content.index.marks.map(m => m.id))
function displayTarget(target: string) {
  const [id, ...keys] = target.split('/')
  const key = keys.join('/')
  if (!marks.has(key)) return targetName(state.value.run, target)
  return targetName(state.value.run, id) + ' · ' + emblemName(key)
}
function recipient(target: string) {
  return state.value.run.team.find(m => m.id === target.split('/')[0])
}
const rewards = computed(() =>
  items.value.map(key => {
    const d = item(key)
    const options = targets(key)
    const single = options.length === 1 ? options[0] : undefined
    const owner = board.value.choices?.[key] && options.length ? recipient(options[0]) : undefined
    return {
      key,
      rarity: d.rarity,
      symbol: symbols[d.category] ?? Present,
      art: itemArt[key],
      capsule: capsules.get(key),
      name: name(key),
      disabled: preserving.value
        ? !market.value.actions.canExecute(keepAction(key))
        : repainting.value
          ? !market.value.actions.canExecute(market.value.redraw(key))
          : !options.some(t => available(key, t)),
      target:
        single && single !== 'party'
          ? displayTarget(single)
          : owner
            ? owner.name + ' · ' + options.length + ' 招可选'
            : '',
      detail: single ? detail(key, single) : d.detail,
      price: props.shop
        ? board.value.sold.includes(key)
          ? '售罄'
          : market.value.price(state.value, key, source(key) === 'supply') + ' 赛尔豆'
        : '',
    }
  }),
)
type Reward = (typeof rewards.value)[number]
const rewardId = (reward: Reward) => reward.key
const shownDetail = ref<string>()
let press: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | undefined
let longPressed: string | undefined

function cancelPress(event?: PointerEvent) {
  if (!press || (event && event.pointerId !== press.id)) return
  clearTimeout(press.timer)
  press = undefined
}
function startPress(event: PointerEvent, reward: Reward) {
  if (!event.isPrimary) return
  cancelPress()
  longPressed = undefined
  if (event.pointerType === 'mouse' || !reward.detail) return
  shownDetail.value = undefined
  const id = rewardId(reward)
  press = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    timer: setTimeout(() => {
      longPressed = id
      shownDetail.value = id
    }, 500),
  }
}
function movePress(event: PointerEvent) {
  if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10)
    cancelPress(event)
}
function hideDetail(reward: Reward) {
  if (shownDetail.value === rewardId(reward)) shownDetail.value = undefined
}
function selectReward(event: MouseEvent, reward: Reward) {
  if (event.detail !== 0 && longPressed === rewardId(reward)) return
  hideDetail(reward)
  choose(reward.key)
}
watch(
  () => [board.value, selected.value, counterPreview.value],
  () => {
    cancelPress()
    shownDetail.value = undefined
  },
)
onBeforeUnmount(() => cancelPress())

const targetOptions = computed(() =>
  selected.value
    ? targets(selected.value).map(target => {
        const m = recipient(target)
        const field = target.split('/')[1]
        const value = m && statList.find(k => field === k)
        return {
          target,
          species: m ? data.getSpecies(m.species) : undefined,
          title: displayTarget(target),
          disabled: !available(selected.value, target),
          detail: item(selected.value).gem
            ? detail(selected.value, target)
            : value && m
              ? '学习力 ' + m.evs[value]
              : m
                ? '体力 ' + Math.ceil(m.hp * 100) + '%'
                : '',
        }
      })
    : [],
)
const { url: bazaar } = useMediaImage(
  () => expeditionArt('bazaar'),
  () => !!props.shop,
)
</script>
<template>
  <div
    class="exp-dock market"
    :class="{ shop }"
    :style="{ '--shop-scene': bazaar ? 'url(' + bazaar + ')' : undefined }"
  >
    <header>
      <h2><component :is="shop ? ShoppingBag : Present" />{{ shop ? '补给商店' : '战后奖励' }}</h2>
      <strong aria-live="polite"><Coin />{{ state.run.coins }} 赛尔豆</strong>
      <VictoryNews v-if="!shop && !selected" :run="state.run" :content="content" />
    </header>
    <div v-if="selected" class="exp-options recipients">
      <div class="selection">
        <button @click="selected = ''">取消</button
        ><ExpeditionImage v-if="selectedArt" :asset="selectedArt" class="selection-item" alt="" /><b>{{
          name(selected)
        }}</b
        ><small>{{ item(selected).detail }}</small>
      </div>
      <div class="grid-targets">
        <button
          v-for="row in targetOptions"
          :key="row.target"
          :disabled="row.disabled"
          @click="execute(action(selected, row.target))"
        >
          <PetIcon v-if="row.species" aria-hidden="true" :species="row.species" :id="row.species.num" />
          <span
            >{{ row.title }}<small v-if="row.detail">{{ row.detail }}</small></span
          >
        </button>
      </div>
    </div>
    <div v-else-if="shop && preview" class="exp-options spoils">
      <div class="counters">
        <button @click="counterPreview = undefined">返回货架</button>
        <button @click="execute(market.counter(preview.key))">换入{{ preview.title }}</button>
      </div>
      <div v-for="row in preview.items" :key="row.key">
        <b>{{ name(row.key, row.targets.length > 1 && item(row.key).bind?.mode === 'single') }}</b>
        <small v-if="row.targets.length">{{ row.targets.map(displayTarget).join('、') }}</small>
        <strong>{{ market.price(state, row.key, false) }} 赛尔豆</strong>
      </div>
    </div>
    <div v-else class="exp-options spoils">
      <div v-if="shop && market.shops.length" class="counters">
        <button v-for="offer in market.shops" :key="offer.key" @click="counterPreview = offer.key">
          {{ offer.title }} · {{ offer.size }} 件
        </button>
      </div>
      <button
        v-if="!shop && !preserving && !repainting && market.clue && market.actions.canExecute(market.track())"
        class="epic"
        @click="emit('openClue')"
      >
        <ExpeditionImage asset="oracle" class="art" alt="" /><span
          ><em>用本次奖励换取线索</em><b>{{ market.clue.title }}</b></span
        >
      </button>
      <el-tooltip
        v-for="r in rewards"
        :key="rewardId(r)"
        :visible="Boolean(r.detail && shownDetail === rewardId(r))"
        :content="r.detail"
        :enterable="false"
        popper-class="exp-reward-tooltip"
      >
        <div
          class="reward-card"
          :tabindex="r.disabled && r.detail ? 0 : undefined"
          :aria-label="r.disabled && r.detail ? r.name + ' · ' + r.detail : undefined"
          @pointerenter="$event.pointerType === 'mouse' && (shownDetail = rewardId(r))"
          @pointerleave="$event.pointerType === 'mouse' && hideDetail(r)"
          @pointerdown="startPress($event, r)"
          @pointermove="movePress"
          @pointerup="cancelPress"
          @pointercancel="cancelPress"
          @lostpointercapture="cancelPress"
          @contextmenu="r.detail && $event.preventDefault()"
          @focusin="
            $event.target instanceof HTMLElement &&
            $event.target.matches(':focus-visible') &&
            (shownDetail = rewardId(r))
          "
          @focusout="hideDetail(r)"
          @keydown.esc.stop="hideDetail(r)"
        >
          <button :class="r.rarity" :disabled="r.disabled" @click="selectReward($event, r)">
            <span class="reward-art" aria-hidden="true">
              <CapsuleArt v-if="r.capsule" :item="r.capsule" class="art" />
              <ExpeditionImage v-else-if="r.art" :asset="r.art" class="art item-icon" alt="" />
              <component v-else :is="r.symbol" class="art" />
            </span>
            <span class="reward-copy">
              <em>{{ rarity[r.rarity] }}{{ r.key === board.treasure ? ' · 挖宝，重抽后消失' : '' }}</em>
              <b>{{ r.name }}</b>
              <small v-if="r.target">{{ r.target }}</small>
              <strong v-if="r.price">{{ r.price }}</strong>
            </span>
          </button>
        </div>
      </el-tooltip>
    </div>
    <footer v-if="repainting"><span>选一颗宝石重绘</span><button @click="repainting = false">取消</button></footer>
    <footer v-else-if="preserving">
      <span
        >选择一项保留 ·
        {{
          preserving === 'shengcai' || !market.rerollPrice(state) ? '免费' : market.rerollPrice(state) + ' 赛尔豆'
        }}</span
      >
      <button @click="preserving = undefined">取消</button>
    </footer>
    <footer v-else-if="!shop && !selected">
      <button v-if="canRedraw" @click="repainting = true">神笔 · 重绘</button>
      <button v-if="canPreserve" @click="preserving = 'shengcai'">生财 · 保留一项重抽</button>
      <button v-if="canKeepAndReroll" @click="preserving = 'reroll'">保留一项重抽</button>
      <button :disabled="!market.actions.canExecute(market.reroll())" @click="execute(market.reroll())">
        <Refresh />{{
          market.rerollPrice(state) ? '重抽 · ' + market.rerollPrice(state) + ' 赛尔豆' : '时沙 · 免费重抽'
        }}
      </button>
      <button
        v-if="market.qualityPrice(state) !== undefined"
        :disabled="!market.actions.canExecute(market.lockQuality())"
        @click="execute(market.lockQuality())"
      >
        <Refresh />锁品质 · {{ market.qualityPrice(state) }} 赛尔豆
      </button>
      <button @click="execute(market.pass())">{{ board.free.length ? '跳过奖励' : '继续行程' }}</button>
    </footer>
  </div>
</template>
<style scoped>
.market {
  box-sizing: border-box;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
}
.market header h2,
.market header strong,
.market header button,
.market footer button,
.selection,
.spoils button,
.grid-targets button {
  display: flex;
  align-items: center;
  gap: 0.45em;
}
.market.shop header {
  padding: 12px;
  min-height: 64px;
  border-radius: 10px;
  background:
    linear-gradient(90deg, #101c2ae8, #101c2a99),
    var(--shop-scene, none) center 52% / cover;
}
.market header h2 svg {
  color: var(--battle-gold);
}
.reward-art {
  display: grid;
  place-items: center;
  width: 3.2em;
  height: 3.2em;
  flex: none;
  color: var(--tint);
  border-radius: 14px;
  background: radial-gradient(ellipse at 40% 30%, color-mix(in srgb, var(--tint) 30%, #152634), #0b1724 78%);
  border: 1px solid color-mix(in srgb, var(--tint) 48%, transparent);
}
.spoils button {
  background: linear-gradient(135deg, color-mix(in srgb, var(--tint) 19%, #111e2ec9), #0e1827b8);
}
.spoils button:focus-visible,
.spoils button:hover:enabled {
  background: linear-gradient(135deg, color-mix(in srgb, var(--tint) 35%, #111e2e), #162b41);
}
.spoils > div:not(.counters, .reward-card) {
  display: grid;
  gap: 4px;
  align-content: start;
  padding: 12px;
}
.counters {
  grid-column: 1/-1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.market .counters button {
  padding: 0.5em 0.9em;
  color: var(--battle-gold);
}
.market svg {
  width: 1.15em;
  height: 1.15em;
  flex: none;
}
.recipients {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 0;
}
.selection-item {
  width: 2em;
  height: 2em;
  object-fit: contain;
}
.selection {
  flex-wrap: wrap;
  padding: 3px;
}
.market .spoils,
.grid-targets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 245px), 1fr));
  gap: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px;
}
.spoils button,
.grid-targets button {
  text-align: left;
  overflow-wrap: anywhere;
  justify-content: flex-start;
}
.spoils button {
  --tint: #c2d8e6;
  gap: 1em;
  padding: 14px 16px;
}
.spoils .rare {
  --tint: #72dbff;
}
.spoils .epic {
  --tint: #e1b3ff;
}
.spoils .legendary,
.spoils .mythic {
  --tint: #ffe175;
}
.spoils button em {
  color: var(--tint);
  font-style: normal;
  font-size: 0.78em;
}
.spoils button b {
  display: block;
  font-size: 1.04em;
}
.spoils button .art {
  width: 2.4em;
  height: 2.4em;
  color: var(--tint);
}
.spoils button .item-icon {
  object-fit: contain;
  filter: drop-shadow(0 2px 3px #0009);
}
.reward-copy {
  display: grid;
  min-width: 0;
  overflow-wrap: anywhere;
}
.reward-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  touch-action: pan-y;
  user-select: none;
}
.reward-card button:disabled {
  pointer-events: none;
}
:global(.exp-reward-tooltip) {
  max-width: min(20rem, calc(100vw - 24px));
  overflow-wrap: anywhere;
}
.grid-targets button .pet-icon {
  width: 2.5em;
  height: 2.5em;
  flex: none;
}
@container (width < 800px) {
  .market .spoils,
  .grid-targets {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
    gap: 7px;
  }
  .spoils button,
  .grid-targets button {
    padding: 8px;
    gap: 10px;
  }
  .spoils button .art {
    width: 2em;
    height: 2em;
  }
  .spoils button em {
    float: right;
    padding: 3px 0 0 9px;
  }
  .spoils button > span:last-child {
    flex: 1;
  }
  .market footer button {
    padding-inline: 9px;
  }
}
@container (width > 1100px) {
  .market .spoils {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 295px), 1fr));
  }
}
</style>

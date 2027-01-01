<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerDigits from '@/components/SeerDigits.vue'
import ItemIcon from './ItemIcon.vue'
import VictoryNews from './VictoryNews.vue'
import { rewardIcon } from './itemArt'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Present, Refresh } from '@element-plus/icons-vue'
import { useGameDataStore } from '@/stores/gameData'
import ExpeditionBag from './ExpeditionBag.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'
import BagSlots from './BagSlots.vue'
import { statList } from '@/utils/teamBuildComparison'
import { trainingLimits } from '@arcadia-eternity/const'
import RerollButton from './RerollButton.vue'
import RewardCard from './RewardCard.vue'
import {
  type marketWindow,
  capsuleChoices,
  type Capsule,
  type Journey,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { emblemName, itemName, targetName, skillChanges, stats } from './labels'
const props = defineProps<{ content: ExpeditionContent; market: ReturnType<typeof marketWindow> }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const market = computed(() => props.market)
const state = computed(() => market.value.actions.checkpoint.state)
const benefits = computed(() => props.content.rewards.benefits(state.value.run))
const board = computed(() => {
  const phase = state.value.run.phase
  if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing reward board')
  return phase.offers
})
type Offer = { key: string; from: 'free' | 'shop' | 'supply' }
const selected = ref<Offer>()
const recipientId = ref('')
const trainingTarget = ref('')
const isStatItem = (key: string) => /^training\.(?:\d+|iv\..+)$/.test(key)
const pickActions = [
  { mode: 'redraw', label: '神笔 · 重绘', style: 'seer-glass exp-action' },
  { mode: 'preserve', label: '生财 · 保留一项重抽', style: 'seer-glass exp-action' },
  { mode: 'keepAndReroll', label: '保留一项重抽', style: 'seer-btn seer-btn--clear' },
] as const
const pickMode = ref<(typeof pickActions)[number]['mode']>()
const rerollPrice = computed(() => market.value.rerollPrice(state.value))
const extraPick = computed(
  () => state.value.run.phase.kind === 'reward' && state.value.run.phase.extraPick && board.value.free.length,
)
const merchant = computed(() => state.value.run.phase.kind === 'reward' && state.value.run.phase.merchant)
const pickButtons = computed(() => {
  const m = market.value
  return pickActions.filter(({ mode }) => board.value.free.some(key => m.actions.canExecute(m[mode](key))))
})
function offers(keys: readonly string[], from: Offer['from']): Offer[] {
  return keys.map(key => ({ key, from }))
}
const items = computed(() => {
  const { resolvedFree, free, shelf, sold } = board.value
  const supplies = merchant.value ? [] : props.content.rewards.supplies(state.value.run.wins)
  return [
    ...offers(resolvedFree?.map(row => row.key) ?? free, 'free'),
    ...offers(shelf, 'shop'),
    ...offers(supplies.filter(key => !shelf.includes(key) || sold.includes(key)), 'supply'),
  ]
})
function targets(key: string) {
  return market.value.targets(state.value, key)
}
const item = props.content.rewards.item
function detail(key: string, target: string, location: 'card' | 'target') {
  const reward = item(key)
  const gem = reward.partnerGem
  if (gem) {
    const member = recipient(target)!
    const n = (member.partnerGems?.[gem.id] ?? 0) + Number(!board.value.sold.includes(key))
    return (n > 1 ? '共 ' + n + ' 颗，' : '') + gem.describe(member, n)
  }
  const m = recipient(target)
  const specific = m && reward.gem?.detailFor?.(m, target.slice(target.indexOf('/') + 1), state.value.run)
  const preview = specific || skillChanges(state.value.run, reward, target, benefits.value)
  // The move picker already shows the full effect above the previews.
  if (location === 'card' && reward.detail && preview) return reward.detail + ' · ' + preview
  return preview || reward.detail
}
function action({ key, from }: Offer, target: string) {
  const m = market.value
  return from === 'free' ? m.take(key, target) : m.buy(key, target, from)
}
function available(offer: Offer, target: string) {
  return market.value.actions.canExecute(action(offer, target))
}
function execute(input: Parameters<typeof market.value.actions.execute>[0]) {
  const { actions } = market.value
  if (!actions.canExecute(input)) return
  actions.execute(input)
  selected.value = undefined
  emit('change', actions.checkpoint.state)
}
function choose({ key, from }: Offer) {
  const mode = pickMode.value
  if (mode) {
    pickMode.value = undefined
    return execute(market.value[mode](key))
  }
  const offer = { key, from }
  const options = targets(key)
  const reward = item(key)
  if (options.length === 1 && !isStatItem(key) && reward.category !== 'memory' && !reward.gem)
    return execute(action(offer, options[0]))

  const first = options.find(t => available(offer, t))
  selectRecipient(recipient(first ?? '')?.id ?? state.value.run.team[0].id)
  selected.value = offer
}
const data = useGameDataStore()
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
  items.value.map(offer => {
    const { key, from } = offer
    const d = item(key)
    const label = itemName(d, data)
    const [title, ...effect] = d.category === 'relic' ? label.split(' · ') : [label]
    const resolved = from === 'free' && board.value.resolvedFree?.find(row => row.key === key)
    const options = resolved ? [] : targets(key)
    const single = resolved ? resolved.target : options.length === 1 ? options[0] : undefined
    const owner = board.value.choices?.[key] && options.length ? recipient(options[0]) : undefined
    return {
      key,
      from,
      rarity: d.rarity,
      art: rewardIcon(key, d.gem?.family, single),
      capsule: capsules.get(key),
      name: title,
      effect: effect.join(' · '),
      disabled: pickMode.value
        ? from !== 'free' || !market.value.actions.canExecute(market.value[pickMode.value](key))
        : !options.some(t => available(offer, t)),
      target:
        single && single !== 'party'
          ? displayTarget(single)
          : owner
            ? owner.name + ' · ' + options.length + ' 招可选'
            : '',
      natureDetail: d.nature ? d.detail + ' · 家族永久解锁' : undefined,
      detail: d.nature ? undefined : single && !resolved ? detail(key, single, 'card') : d.detail,
      price:
        from === 'free'
          ? resolved
            ? resolved.claimed
              ? '已领取'
              : '未选取'
            : ''
          : from === 'shop' && board.value.sold.includes(key)
            ? '售罄'
            : market.value.price(state.value, key, from === 'supply'),
    }
  }),
)
type Reward = (typeof rewards.value)[number]
const rewardId = (reward: Reward) => reward.from + '/' + reward.key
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
function showFocusedDetail(event: FocusEvent, reward: Reward) {
  if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
    shownDetail.value = rewardId(reward)
  }
}
function hideDetail(reward: Reward) {
  if (shownDetail.value === rewardId(reward)) shownDetail.value = undefined
}
function selectReward(event: MouseEvent, reward: Reward) {
  if (event.detail !== 0 && longPressed === rewardId(reward)) return
  hideDetail(reward)
  choose(reward)
}
watch(
  () => [board.value, selected.value],
  () => {
    cancelPress()
    shownDetail.value = undefined
  },
)
onBeforeUnmount(() => cancelPress())

const member = computed(() => state.value.run.team.find(m => m.id === recipientId.value) ?? state.value.run.team[0])
const targetOptions = computed(() => {
  const offer = selected.value
  if (!offer) return []
  const { key } = offer
  const reward = item(key)
  return targets(key).map(target => {
    const m = recipient(target)
    const field = target.split('/')[1]
    const value = m && statList.find(k => field === k)
    const input = action(offer, target)
    return {
      target,
      input,
      owner: m?.id,
      emblem: reward.category === 'emblem' ? rewardIcon(key, undefined, target) : undefined,
      title: displayTarget(target),
      disabled: !market.value.actions.canExecute(input),
      changes: skillChanges(state.value.run, reward, target, benefits.value),
      detail:
        reward.gem || reward.partnerGem
          ? detail(key, target, 'target')
          : value && m
            ? '学习力 ' + m.evs[value]
            : m
              ? '体力 ' + Math.ceil(m.hp * 100) + '%'
              : '',
    }
  })
})
const training = computed(() => {
  if (!selected.value || !isStatItem(selected.value.key)) return
  const { key } = selected.value
  const current = state.value
  const reward = item(key)
  const options = new Map(targetOptions.value.filter(row => !row.disabled).map(row => [row.target, row.input]))
  const recipient = member.value
  const bonus = benefits.value
  const field = key.startsWith('training.iv.') ? 'ivs' : 'evs'
  const total = Object.values(recipient.evs).reduce((sum, value) => sum + value, 0)
  const rows = statList.map(stat => {
    const target = recipient.id + '/' + stat
    const before = recipient[field][stat]
    const input = options.get(target)
    if (reward.ivGain && input) {
      const low = Math.min(31, before + reward.ivGain[0])
      const high = Math.min(31, before + reward.ivGain[1])
      return {
        target,
        input,
        label: stats[stat],
        before,
        after: low === high ? String(low) : low + '～' + high,
        gain: low - before,
        random: low !== high,
      }
    }
    const after = input
      ? reward.apply(current, target, bonus, props.content).run.team.find(m => m.id === recipient.id)![field][stat]
      : before
    return { target, input, label: stats[stat], before, after, gain: after - before, random: false }
  })
  return { field, total, rows, choice: rows.find(row => row.target === trainingTarget.value && row.gain > 0) }
})
function selectRecipient(id: string) {
  recipientId.value = id
  trainingTarget.value = ''
}
function confirmTraining() {
  const choice = training.value?.choice
  if (choice?.input) execute(choice.input)
}

const eligible = computed(() => targetOptions.value.flatMap(row => (row.owner && !row.disabled ? [row.owner] : [])))
const rows = computed(() => targetOptions.value.filter(row => !row.owner || row.owner === member.value.id))
const gemTargets = computed(() => new Map(rows.value.map(row => [row.target, row])))
function gemTarget(move: string) {
  return gemTargets.value.get(member.value.id + '/' + move)
}
function applyGem(move: string) {
  const row = gemTarget(move)
  if (row && !row.disabled) execute(row.input)
}
const otherTargets = computed(() => {
  if (!selected.value || !item(selected.value.key).gem) return rows.value
  return rows.value.filter(row => !member.value.skills.some(move => gemTarget(move) === row))
})
</script>
<template>
  <div class="exp-dock market seer-window seer-window--metal seer-scroll">
    <header>
      <h2><Present />{{ merchant ? '巡回商人' : '战后补给' }}</h2>
      <strong class="seer-currency seer-counter" aria-live="polite"
        ><SeerDigits tone="gold" :value="state.run.coins" /> 赛尔豆</strong
      >
      <VictoryNews v-if="!merchant" :run="state.run" :content="content" omit-moves />
    </header>
    <ExpeditionSelection v-if="selected" :title="itemName(item(selected.key), data)" @close="selected = undefined">
      <ExpeditionBag :run="state.run" :member="member" :eligible="eligible" @select="selectRecipient">
        <div class="item-summary seer-display">
          <ItemIcon :icon="rewardIcon(selected.key, item(selected.key).gem?.family)" class="selection-item" />
          <span>{{ item(selected.key).detail }}</span>
          <strong class="seer-currency" v-if="selected.from !== 'free'"
            >{{ market.price(state, selected.key, selected.from === 'supply') }} 赛尔豆</strong
          >
        </div>
        <div v-if="training" class="training seer-scroll">
          <div v-if="training.field === 'evs'" class="training-total" aria-live="polite">
            总学习力 {{ training.total }} / {{ trainingLimits.effortTotal }}
            <strong v-if="training.choice">+{{ training.choice.gain }}</strong>
          </div>
          <div class="training-stats" role="group" aria-label="选择属性">
            <button
              v-for="row in training.rows"
              class="seer-tab"
              :key="row.target"
              type="button"
              :disabled="row.gain <= 0"
              :aria-pressed="row.target === trainingTarget"
              @click="trainingTarget = row.target"
            >
              <b>{{ row.label }}</b>
              <span
                >{{ row.before }}<template v-if="row.gain > 0"> → {{ row.after }}</template></span
              >
              <strong v-if="row.gain > 0 && !row.random">+{{ row.gain }}</strong>
              <small v-else-if="training.field === 'ivs' && !row.gain">已达标</small>
              <small
                v-else-if="
                  training.field === 'evs' &&
                  (row.before >= trainingLimits.effort || training.total >= trainingLimits.effortTotal)
                "
                >已满</small
              >
            </button>
          </div>
          <SeerButton
            variant="reflect" tone="gold" class="training-confirm"
            :disabled="!training.choice"
            @click="confirmTraining"
          >
            {{
              training.choice
                ? '使用 · ' + training.choice.label + (training.choice.random ? '' : ' +' + training.choice.gain)
                : '使用道具'
            }}
          </SeerButton>
        </div>
        <template v-else>
          <BagSlots
            v-if="item(selected.key).gem"
            :content="content"
            :member="member"
            :active="move => !!gemTarget(move)"
            :allowed="move => !gemTarget(move)?.disabled"
            @pick="(_, move) => applyGem(move)"
          >
            <template #default="{ move }">
              <strong v-if="gemTarget(move)" class="gem-preview">{{ gemTarget(move)?.detail }}</strong>
              <small v-if="gemTarget(move)?.changes && gemTarget(move)?.changes !== gemTarget(move)?.detail">{{
                gemTarget(move)?.changes
              }}</small>
            </template>
          </BagSlots>
          <div v-if="otherTargets.length" class="grid-targets seer-scroll">
            <button
              v-for="row in otherTargets"
              class="seer-slot"
              :key="row.target"
              :disabled="row.disabled"
              @click="execute(row.input)"
            >
              <ItemIcon v-if="row.emblem" :icon="row.emblem" />

              <span
                >{{ row.title }}<small v-if="row.detail">{{ row.detail }}</small>
                <small v-if="row.changes && row.changes !== row.detail">{{ row.changes }}</small></span
              >
            </button>
          </div>
        </template>
      </ExpeditionBag>
    </ExpeditionSelection>
    <div class="spoils seer-scroll">
      <template v-for="(r, i) in rewards" :key="rewardId(r)">
        <div class="seer-section-title" v-if="i === 0 || r.from !== rewards[i - 1].from">
          {{ r.from === 'free' ? '选取战利品' : r.from === 'shop' ? '商店货架' : '购买常备补给' }}
        </div>
        <el-tooltip
          :visible="Boolean(r.detail && shownDetail === rewardId(r))"
          :content="r.detail"
          :enterable="false"
          popper-class="exp-reward-tooltip seer-popper-tip"
        >
          <div
            class="reward-card"
            :data-source="r.from"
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
            @focusin="showFocusedDetail($event, r)"
            @focusout="hideDetail(r)"
            @keydown.esc.stop="hideDetail(r)"
          >
            <RewardCard
              :reward="r"
              :refined="board.refined?.includes(r.key)"
              :treasure="r.key === board.treasure"
              @click="selectReward($event, r)"
            />
          </div>
        </el-tooltip>
      </template>
    </div>
    <footer v-if="pickMode">
      <span v-if="pickMode === 'redraw'">选一颗宝石重绘</span>
      <span v-else
        >选择一项保留 · {{ pickMode === 'preserve' || !rerollPrice ? '免费' : rerollPrice + ' 赛尔豆' }}</span
      >
      <SeerButton variant="glass" class="exp-action" @click="pickMode = undefined">取消</SeerButton>
    </footer>
    <footer v-else-if="merchant && !selected">
      <SeerButton variant="glass" class="exp-action" @click="execute(market.pass())">离开商人</SeerButton>
    </footer>
    <footer v-else-if="!selected">
      <span v-if="extraPick">贪婪宝箱 · 再选一件</span>
      <button v-for="button in pickButtons" :key="button.mode" :class="button.style" @click="pickMode = button.mode">
        {{ button.label }}
      </button>
      <RerollButton
        :price="rerollPrice"
        v-if="board.free.length && !extraPick"
        :disabled="!market.actions.canExecute(market.reroll())"
        @click="execute(market.reroll())"
      />
      <SeerButton
        variant="glass" class="exp-action"
        v-if="market.qualityPrice(state) !== undefined"
        :disabled="!market.actions.canExecute(market.lockQuality())"
        @click="execute(market.lockQuality())"
      >
        <Refresh />锁品质 · <span class="seer-currency">{{ market.qualityPrice(state) }} 赛尔豆</span>
      </SeerButton>
    </footer>
  </div>
</template>
<style scoped>
.market {
  box-sizing: border-box;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.market header h2,
.market header strong,
.market header button,
.market footer button,
.item-summary,
.grid-targets button {
  display: flex;
  align-items: center;
  gap: 0.45em;
}
.market header h2 svg {
  color: var(--battle-gold);
}
.market .spoils .seer-section-title {
  grid-column: 1/-1;
  font-size: 1.08em;
  padding-block: 0.35em;
}
.market footer .seer-btn {
  min-height: 42px;
}
.market footer {
  border-top: 1px solid #24475b;
  padding-top: 9px;
}
.market header svg,
.market footer svg {
  width: 1.15em;
  height: 1.15em;
  flex: none;
}
.gem-preview {
  display: block;
  color: #ffdf89;
  margin-top: 0.5rem;
}
.item-summary {
  margin-bottom: 1rem;
}
.item-summary strong {
  color: #ffdf89;
}
.training {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  display: grid;
  align-content: start;
  gap: 8px;
  padding: 4px;
}
.training-total,
.training-stats button {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}
.training-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr));
  gap: 6px;
}
.training-stats button {
  padding: 12px;
  justify-content: space-between;
  text-align: left;
}
.training-stats button strong,
.training-stats button small {
  margin-inline-start: auto;
}
.training-total strong,
.training-stats strong {
  color: var(--battle-gold);
}
.training-confirm {
  justify-self: end;
}
.selection-item {
  width: 2em;
  height: 2em;
  object-fit: contain;
}
.item-summary {
  flex-wrap: wrap;
  padding: 12px;
  color: var(--seer-text);
}
.market .spoils,
.grid-targets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 245px), 1fr));
  gap: 8px;
  grid-auto-rows: max-content;
  align-content: start;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px;
}
.grid-targets button {
  padding: 10px;
  text-align: left;
  overflow-wrap: anywhere;
  justify-content: flex-start;
}
.reward-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  touch-action: pan-y;
  user-select: none;
}
:global(.exp-reward-tooltip) {
  max-width: min(20rem, calc(100vw - 24px));
  overflow-wrap: anywhere;
}
@container (width < 800px) {
  .market .spoils,
  .grid-targets {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
    gap: 7px;
  }
  .grid-targets button {
    padding: 8px;
    gap: 10px;
  }
  .market footer button {
    padding-inline: 9px;
  }
}
@container (width > 1100px) {
  .market .spoils {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  }
}
@container (width >=780px) and (width <1100px) {
  .market .spoils {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (width < 470px) {
  .market header strong {
    font-size: 0.9em;
  }
  .market footer .seer-btn {
    font-size: 0.92em;
    padding: 4px 6px;
  }
}
@container (360px <= width < 540px) {
  .market .spoils {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

}
</style>

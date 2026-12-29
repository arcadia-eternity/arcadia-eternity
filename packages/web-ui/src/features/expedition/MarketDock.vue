<script setup lang="ts">
import SeerDigits from '@/components/SeerDigits.vue'
import ItemIcon from './ItemIcon.vue'
import VictoryNews from './VictoryNews.vue'
import { rewardIcon } from './itemArt'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Present, Refresh } from '@element-plus/icons-vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import ExpeditionBag from './ExpeditionBag.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'
import BagSlots from './BagSlots.vue'
import { statList } from '@/utils/teamBuildComparison'
import { trainingLimits } from '@arcadia-eternity/const'
import CapsuleArt from './CapsuleArt.vue'
import {
  type marketWindow,
  capsuleChoices,
  type Capsule,
  type Journey,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { emblemName, rewardName, targetName, skillChanges, stats } from './labels'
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
const selected = ref('')
const recipientId = ref('')
const trainingTarget = ref('')
const isStatItem = (key: string) => /^training\.(?:\d+|iv\..+)$/.test(key)
const selectedArt = computed(() =>
  rewardIcon(selected.value, selected.value ? item(selected.value).gem?.family : undefined),
)
const preserving = ref<'shengcai' | 'reroll'>()
const extraPick = computed(
  () => state.value.run.phase.kind === 'reward' && state.value.run.phase.extraPick && board.value.free.length,
)
const merchant = computed(() => state.value.run.phase.kind === 'reward' && state.value.run.phase.merchant)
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
const supplies = computed(() => (merchant.value ? [] : props.content.rewards.supplies(state.value.run.wins)))
type OfferSource = 'free' | 'shop' | 'supply'
const items = computed(() => [
  ...(board.value.resolvedFree?.map(row => row.key) ?? board.value.free).map(key => ({ key, source: 'free' as const })),
  ...board.value.shelf.map(key => ({ key, source: 'shop' as const })),
  ...supplies.value
    .filter(key => !board.value.shelf.includes(key) || board.value.sold.includes(key))
    .map(key => ({ key, source: 'supply' as const })),
])
const selectedSource = ref<OfferSource>('free')
function targets(key: string) {
  return market.value.targets(state.value, key)
}
const item = props.content.rewards.item
function name(key: string) {
  const d = item(key)
  if (d.nature) return '性格药剂 · ' + gameplayName('nature', d.nature, data.getNature(d.nature)?.name)
  return d.title ?? rewardName(key)
}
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
function action(key: string, target: string, from: OfferSource) {
  const m = market.value
  return from === 'free' ? m.take(key, target) : m.buy(key, target, from)
}
function available(key: string, target: string, from: OfferSource) {
  return market.value.actions.canExecute(action(key, target, from))
}
function execute(input: Parameters<typeof market.value.actions.execute>[0]) {
  const { actions } = market.value
  if (!actions.canExecute(input)) return
  actions.execute(input)
  selected.value = ''
  emit('change', actions.checkpoint.state)
}
function choose(key: string, from: OfferSource) {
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
  if (options.length === 1 && !isStatItem(key) && item(key).category !== 'memory' && !item(key).gem)
    execute(action(key, options[0], from))
  else {
    recipientId.value = recipient(options.find(t => available(key, t, from)) ?? '')?.id ?? state.value.run.team[0].id
    trainingTarget.value = ''
    selectedSource.value = from
    selected.value = key
  }
}
const data = useGameDataStore()
const rarity = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', mythic: '神话' }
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
  items.value.map(({ key, source: from }) => {
    const d = item(key)
    const [title, ...effect] = d.category === 'relic' ? name(key).split(' · ') : [name(key)]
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
      disabled: preserving.value
        ? from !== 'free' || !market.value.actions.canExecute(keepAction(key))
        : repainting.value
          ? from !== 'free' || !market.value.actions.canExecute(market.value.redraw(key))
          : !options.some(t => available(key, t, from)),
      target:
        single && single !== 'party'
          ? displayTarget(single)
          : owner
            ? owner.name + ' · ' + options.length + ' 招可选'
            : '',
      natureDetail: d.nature ? d.detail : undefined,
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
  choose(reward.key, reward.from)
}
watch(
  () => [board.value, selected.value],
  () => {
    cancelPress()
    shownDetail.value = undefined
  },
)
onBeforeUnmount(() => cancelPress())

const training = computed(() => {
  const key = selected.value
  if (!isStatItem(key)) return
  const current = state.value
  const reward = item(key)
  const options = new Set(targets(key).filter(t => available(key, t, selectedSource.value)))
  const member = current.run.team.find(m => m.id === recipientId.value)
  const bonus = benefits.value
  const field = key.startsWith('training.iv.') ? 'ivs' : 'evs'
  const total = member ? Object.values(member.evs).reduce((sum, value) => sum + value, 0) : 0
  const rows = member
    ? statList.map(stat => {
        const target = member.id + '/' + stat
        const before = member[field][stat]
        if (reward.ivGain && options.has(target)) {
          const low = Math.min(31, before + reward.ivGain[0])
          const high = Math.min(31, before + reward.ivGain[1])
          return {
            target,
            label: stats[stat],
            before,
            after: low === high ? String(low) : low + '～' + high,
            gain: low - before,
            random: low !== high,
          }
        }
        const after = options.has(target)
          ? reward.apply(current, target, bonus, props.content).run.team.find(m => m.id === member.id)![field][stat]
          : before
        return { target, label: stats[stat], before, after, gain: after - before, random: false }
      })
    : []
  return { field, total, rows, choice: rows.find(row => row.target === trainingTarget.value && row.gain > 0) }
})
function selectRecipient(id: string) {
  recipientId.value = id
  trainingTarget.value = ''
}
function confirmTraining() {
  const choice = training.value?.choice
  if (choice) execute(action(selected.value, choice.target, selectedSource.value))
}

const targetOptions = computed(() =>
  selected.value
    ? targets(selected.value).map(target => {
        const m = recipient(target)
        const field = target.split('/')[1]
        const value = m && statList.find(k => field === k)
        return {
          target,
          owner: m?.id,
          emblem:
            item(selected.value).category === 'emblem' ? rewardIcon(selected.value, undefined, target) : undefined,
          title: displayTarget(target),
          disabled: !available(selected.value, target, selectedSource.value),
          changes: skillChanges(state.value.run, item(selected.value), target, benefits.value),
          detail:
            item(selected.value).gem || item(selected.value).partnerGem
              ? detail(selected.value, target, 'target')
              : value && m
                ? '学习力 ' + m.evs[value]
                : m
                  ? '体力 ' + Math.ceil(m.hp * 100) + '%'
                  : '',
        }
      })
    : [],
)
const member = computed(() => state.value.run.team.find(m => m.id === recipientId.value) ?? state.value.run.team[0])
const eligible = computed(() => targetOptions.value.flatMap(row => (row.owner && !row.disabled ? [row.owner] : [])))
const rows = computed(() => targetOptions.value.filter(row => !row.owner || row.owner === member.value.id))
const gemTargets = computed(() => new Map(rows.value.map(row => [row.target, row])))
function gemTarget(move: string) {
  return gemTargets.value.get(member.value.id + '/' + move)
}
function applyGem(move: string) {
  const row = gemTarget(move)
  if (row && !row.disabled) execute(action(selected.value, row.target, selectedSource.value))
}
const otherTargets = computed(() =>
  rows.value.filter(row => !item(selected.value).gem || !member.value.skills.some(move => gemTarget(move) === row)),
)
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
    <ExpeditionSelection v-if="selected" :title="name(selected)" @close="selected = ''">
      <ExpeditionBag :run="state.run" :member="member" :eligible="eligible" @select="selectRecipient">
        <div class="item-summary seer-display">
          <ItemIcon :icon="selectedArt" class="selection-item" />
          <span>{{ item(selected).detail }}</span>
          <strong class="seer-currency" v-if="selectedSource !== 'free'"
            >{{ market.price(state, selected, selectedSource === 'supply') }} 赛尔豆</strong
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
          <button
            class="training-confirm seer-btn seer-btn--gold"
            type="button"
            :disabled="!training.choice"
            @click="confirmTraining"
          >
            {{
              training.choice
                ? '使用 · ' + training.choice.label + (training.choice.random ? '' : ' +' + training.choice.gain)
                : '使用道具'
            }}
          </button>
        </div>
        <template v-else>
          <BagSlots
            v-if="item(selected).gem"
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
              @click="execute(action(selected, row.target, selectedSource))"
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
    <div class="exp-options spoils seer-scroll">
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
            <button
              class="seer-slot seer-reward-card seer-rarity-frame"
              :class="r.rarity"
              :disabled="r.disabled"
              @click="selectReward($event, r)"
            >
              <span class="reward-art seer-inventory-slot" aria-hidden="true">
                <CapsuleArt v-if="r.capsule" :item="r.capsule" class="art" />
                <ItemIcon v-else :icon="r.art" class="art item-icon" />
              </span>
              <span class="reward-copy">
                <em
                  >{{ rarity[r.rarity] }}{{ board.refined?.includes(r.key) ? ' · 精炼 ↑' : ''
                  }}{{ r.key === board.treasure ? ' · 挖宝，重抽后消失' : '' }}</em
                >
                <b>{{ r.name }}</b><small v-if="r.effect">{{ r.effect }}</small>
                <small v-if="r.natureDetail">{{ r.natureDetail }}</small>
                <small v-if="r.target">{{ r.target }}</small>
                <strong v-if="typeof r.price === 'number'" class="seer-currency">{{ r.price }} 赛尔豆</strong
                ><strong v-else-if="r.price">{{ r.price }}</strong>
              </span>
            </button>
          </div>
        </el-tooltip>
      </template>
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
    <footer v-else-if="merchant && !selected">
      <button @click="execute(market.pass())">离开商人</button>
    </footer>
    <footer v-else-if="!selected">
      <span v-if="extraPick">贪婪宝箱 · 再选一件</span>
      <button v-if="canRedraw" @click="repainting = true">神笔 · 重绘</button>
      <button v-if="canPreserve" @click="preserving = 'shengcai'">生财 · 保留一项重抽</button>
      <button class="seer-btn seer-btn--clear" v-if="canKeepAndReroll" @click="preserving = 'reroll'">
        保留一项重抽
      </button>
      <button
        class="seer-btn seer-btn--reflect seer-refresh"
        v-if="board.free.length && !extraPick"
        :disabled="!market.actions.canExecute(market.reroll())"
        @click="execute(market.reroll())"
      >
        <Refresh /><template v-if="market.rerollPrice(state)"
          >重抽 · <span class="seer-currency">{{ market.rerollPrice(state) }} 赛尔豆</span></template
        ><template v-else>时沙 · 免费重抽</template>
      </button>
      <button
        v-if="market.qualityPrice(state) !== undefined"
        :disabled="!market.actions.canExecute(market.lockQuality())"
        @click="execute(market.lockQuality())"
      >
        <Refresh />锁品质 · <span class="seer-currency">{{ market.qualityPrice(state) }} 赛尔豆</span>
      </button>
    </footer>
  </div>
</template>
<style scoped>
.market {
  box-sizing: border-box;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
}
.market header h2,
.market header strong,
.market header button,
.market footer button,
.item-summary,
.spoils button,
.grid-targets button {
  display: flex;
  align-items: center;
  gap: 0.45em;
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
}
.market .spoils .seer-section-title {
  grid-column: 1/-1;
  font-size: 1.08em;
  padding-block: 0.35em;
}
.market .spoils .seer-reward-card {
  display: flex;
  padding: 0.56em 0.65em;
  gap: 0.65em;
  border-color: #375c71;
  font-size: 1em;
}
.market .spoils .seer-reward-card:hover:enabled {
  border-color: var(--tint);
}
.market .spoils .seer-reward-card:disabled {
  opacity: 0.65;
}
.market .spoils .seer-reward-card:disabled .reward-art {
  filter: grayscale(0.85);
}
.market .spoils .reward-copy small {
  font: 0.88em/1.35 var(--seer-body);
  color: #c0dcea;
}
.reward-card[data-source='free'] .reward-art {
  width: 3.7em;
  height: 3.7em;
}
.reward-card[data-source='free'] .art {
  width: 2.9em;
  height: 2.9em;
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
.spoils button,
.grid-targets button {
  padding: 10px;
  text-align: left;
  overflow-wrap: anywhere;
  justify-content: flex-start;
}
.spoils button em {
  color: var(--tint);
  font-style: normal;
  font-size: 0.78em;
}
.spoils button b {
  display: block;
  font: 1.08em/1.35 var(--seer-title);
}
.spoils button .art {
  width: 2.4em;
  height: 2.4em;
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
  .market .spoils .seer-reward-card {
    font-size: 0.92em;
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
  .market .spoils .seer-reward-card {
    font-size: 0.92em;
    padding: 0.55em 0.4em;
    gap: 0.36em;
    flex-direction: column;
    text-align: center;
    justify-content: flex-start;
  }
  .market .spoils .reward-art {
    width: 3em;
    height: 3em;
  }
  .market .spoils .art {
    width: 2.5em;
    height: 2.5em;
  }
  .market .spoils .reward-copy small {
    font-size: 0.95em;
  }
}
</style>

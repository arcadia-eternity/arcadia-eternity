<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, Collection, Ticket, Trophy } from '@element-plus/icons-vue'
import i18next from 'i18next'
import { arenaBoard, arenaQuote, exhibitionPurse, type Run } from '@arcadia-eternity/expedition'
import { useSound } from '@/composition/sound'
import dispute from './arena-audio/special/dispute.mp3'
import ExpeditionImage from './ExpeditionImage.vue'
import PartnerArt from './PartnerArt.vue'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import type { ExhibitionHistory } from './exhibition'
import ArenaAlbum from './ArenaAlbum.vue'

const props = defineProps<{
  run: Run
  busy: boolean
  series?: number
  closed?: boolean
  album?: Pick<ExhibitionHistory, 'cards' | 'count'>
}>()
const emit = defineEmits<{ choose: [key: string] }>()
const board = computed(() => arenaBoard(props.run))
const currency = computed(() => (board.value.exhibition ? '筹码' : '豆'))
const result = computed(() => board.value.result)
const reading = ref(false)
const continuation = computed(() => {
  if (props.closed) return { action: 'leave', label: '公演结束 · 返回营地' }
  if (!board.value.final) return { action: 'next', label: '下一场' }
  if (board.value.exhibition) return { action: 'again', label: '再来三场' }
  return { action: 'leave', label: '继续赶路' }
})
const courtyard = computed(() => board.value.id === 's20')
const { playBundledEffect, stopEffects } = useSound()
watch(
  () => board.value.id === 's16' && !!result.value && result.value.winner !== 'draw',
  showInterview => {
    if (showInterview) playBundledEffect(dispute, 0.95)
    else stopEffects()
  },
  { immediate: true },
)
const sides = { red: '红方', blue: '蓝方' }
const stakes = [
  { label: '小注', holes: 1 },
  { label: '正注', holes: 2 },
  { label: '重注', holes: 4 },
] as const
const outcome = { won: '押中', lost: '未中', void: '退票', watched: '观战' }
type BetPick = keyof typeof sides | 'prop'
const pick = ref<BetPick>()
const selected = computed(() => (result.value ? result.value.pick : pick.value))
const holes = ref<(typeof stakes)[number]['holes']>(1)
watch(
  () => board.value.round,
  () => {
    pick.value = undefined
    holes.value = 1
  },
)

const offers = computed(() =>
  result.value
    ? []
    : stakes.map(stake => ({
        ...stake,
        ...arenaQuote(props.run, pick.value ?? 'red', stake.holes),
      })),
)
const quote = computed(() => offers.value.find(s => s.holes === holes.value))
function label(side: BetPick) {
  return side === 'prop' ? '「' + board.value.prop?.name + '」' : sides[side]
}
function speciesLabel(side: 'red' | 'blue') {
  const { name, species } = board.value[side]
  const text = species && i18next.t(species + '.name', { ns: 'species', defaultValue: '' })
  return text === name ? '' : text
}
function choose(key: string) {
  if (!props.busy) emit('choose', key)
}
function signed(amount: number) {
  return amount > 0 ? '+' + amount : String(amount)
}
</script>

<template>
  <section class="arena-desk" aria-label="沙漠之鹰斗鸡场" :inert="busy">
    <ExpeditionImage asset="map-350" class="backdrop" alt="" />
    <div class="desk-layout">
      <div class="desk-scroll" :key="board.round">
        <header>
          <h2>{{ board.title ?? '沙漠之鹰斗鸡场' }}</h2>
          <span class="round"
            ><template v-if="board.exhibition">公演第 {{ series }} 轮 · </template>第 {{ board.round }} / 3 场</span
          >
          <strong class="balance"
            ><ItemIcon v-if="!board.exhibition" :icon="rewardIcon('coins')" />{{ run.coins }}
            {{ board.exhibition ? '筹码' : '赛尔豆' }}</strong
          >
          <button
            v-if="album"
            class="album-open"
            type="button"
            aria-label="选手图鉴"
            aria-haspopup="dialog"
            @click="reading = true"
          >
            <Collection aria-hidden="true" /><span>选手图鉴</span>
            <b>{{ album.count.value }}/{{ album.cards.value.length }}</b>
          </button>
        </header>
        <div v-if="board.line" class="call">
          <ExpeditionImage class="host" asset="npc-54_0" alt="周扒皮" />
          <p>
            {{ board.line }}
            <span v-if="board.mascot">{{ board.mascot.line }}</span>
          </p>
          <PartnerArt v-if="board.mascot" class="mascot" :species="board.mascot.species" />
        </div>

        <div class="draw">
          <div class="pair" role="group" aria-label="胜负票">
            <button
              v-for="(side, id) in sides"
              :key="id"
              type="button"
              class="arena-pick"
              :class="id"
              :aria-pressed="selected === id"
              :disabled="busy || !!result || !board.remaining"
              @click="pick = id"
            >
              <span class="fighter">
                <PartnerArt v-if="board[id].species" :species="board[id].species" />
                <span v-else class="sealed" aria-hidden="true">?</span>
                <span class="flag">{{ side }}</span>
                <strong v-if="result?.winner === id" class="win-flag"><Trophy />胜</strong>
                <span v-else-if="!courtyard" class="odds">×{{ board.odds[id].toFixed(2) }}</span>
              </span>
              <span class="name">
                <Check v-if="selected === id" />
                <b>{{ board[id].name }}</b>
                <small v-if="speciesLabel(id)">{{ speciesLabel(id) }}</small>
              </span>
              <span v-if="!result" class="clue">{{ board[id].clue }}</span>
            </button>
            <i class="versus" aria-hidden="true">VS</i>
          </div>
          <button
            v-if="board.prop && board.odds.prop"
            type="button"
            class="arena-pick prop"
            :aria-pressed="selected === 'prop'"
            :disabled="busy || !!result || !board.remaining"
            @click="pick = 'prop'"
          >
            <Check v-if="selected === 'prop'" />
            <Ticket v-else />
            <span
              ><b>{{ board.prop.name }}</b> <span class="clue">{{ board.prop.clue }}</span></span
            >
            <strong v-if="result && result.winner !== 'draw' && result.outcome !== 'void'">{{
              result.propHit ? '达成' : '未达成'
            }}</strong>
            <strong v-else-if="!courtyard">×{{ board.odds.prop.toFixed(2) }}</strong>
          </button>
        </div>

        <section class="stub" aria-label="六格票">
          <div class="punch">
            <b>余 {{ board.remaining }} 格</b>
            <span
              v-for="i in 6"
              :key="i"
              aria-hidden="true"
              :class="{ punched: i <= 6 - board.remaining, gift: i === 1 && board.free }"
              >{{ i === 1 && board.free ? '赠' : '' }}</span
            >
          </div>

          <div v-if="result" class="arena-result" role="status">
            <div class="verdict">
              <b>{{ result.winner === 'draw' ? '平局' : sides[result.winner] + '胜' }}</b>
              <span>{{ result.turns }} 回合</span>
              <strong :class="result.outcome">{{ outcome[result.outcome] }}</strong>
            </div>
            <template v-if="result.pick">
              <p>
                押{{ label(result.pick) }} <b v-if="!courtyard">×{{ board.odds[result.pick]?.toFixed(2) }}</b>
              </p>
              <p>
                实付 {{ result.paid }} <b>返还 {{ result.returned }}</b>
              </p>
              <p v-if="result.outcome === 'void'">
                {{ board.exhibition ? '已退回格数与实付筹码' : '已退回格数与实付赛尔豆' }}
              </p>
              <p v-else>
                本场净收益 <strong>{{ signed(result.returned - result.paid) }} {{ currency }}</strong>
              </p>
              <b v-if="result.tickets" class="prize"
                ><ItemIcon :icon="rewardIcon('voucher.regular')" />普通扭蛋券 +{{ result.tickets }}</b
              >
            </template>
            <div v-if="board.exhibition" class="total">本轮 {{ signed(board.net) }} 筹码</div>
            <div v-else class="total">累计 {{ signed(board.net) }} 豆 · 普通扭蛋券 ×{{ board.tickets }}</div>
            <button type="button" class="arena-confirm" :disabled="busy" @click="choose(continuation.action)">
              {{ continuation.label }}
            </button>
          </div>

          <template v-else-if="quote && board.remaining">
            <div class="stakes" role="group" aria-label="押注格数">
              <button
                v-for="offer in offers"
                :key="offer.holes"
                type="button"
                class="arena-stake"
                :aria-pressed="holes === offer.holes"
                :disabled="busy || !offer.enabled"
                @click="holes = offer.holes"
              >
                {{ offer.label }} <small>{{ offer.holes }} 格</small>
                <span v-if="offer.holes > board.remaining">格数不足</span>
                <span v-else-if="offer.paid > run.coins">差 {{ offer.paid - run.coins }} {{ currency }}</span>
                <span v-else>{{ offer.paid ? '付 ' + offer.paid : '免费' }}</span>
              </button>
            </div>
            <div class="receipt" aria-live="polite">
              <p>
                票面 {{ quote.face }} {{ currency }} <b v-if="board.free">首注抵 {{ board.unit }}</b>
              </p>
              <p>
                {{ courtyard ? '退票返还' : '猜中返还' }}
                <strong>{{ pick ? quote.payout : '—' }} {{ currency }}</strong>
              </p>
              <p v-if="!pick && !board.tickets && quote.tickets" class="prize">
                <ItemIcon :icon="rewardIcon('voucher.regular')" />首次猜中得普通扭蛋券 ×1
              </p>
              <p v-else-if="pick && quote.tickets" class="prize">
                <ItemIcon :icon="rewardIcon('voucher.regular')" />猜中得普通扭蛋券 ×{{ quote.tickets }}
              </p>
            </div>
            <button
              type="button"
              class="arena-confirm"
              :disabled="busy || !pick || !quote.enabled"
              @click="choose(quote.key)"
            >
              <template v-if="!quote.enabled">余额不足</template>
              <template v-else-if="pick"
                >押{{ label(pick) }} · {{ quote.paid ? '付 ' + quote.paid + ' ' + currency : '免费' }}</template
              >
              <template v-else>选一张票</template>
            </button>
            <small v-if="courtyard">4 回合未分胜负退票</small>
            <small v-else>赔率含本金 · 8 回合未分胜负退票</small>
          </template>
          <template v-else>
            <b>六格已用完</b>
            <p>{{ board.exhibition ? '本轮' : '累计' }} {{ signed(board.net) }} {{ currency }}</p>
            <p v-if="!board.exhibition">普通扭蛋券 ×{{ board.tickets }}</p>
          </template>
        </section>
      </div>

      <footer>
        <div v-if="board.preview || board.exhibition" class="arena-info">
          <span v-if="board.preview" class="preview">{{ board.preview }}</span>
          <span v-if="board.exhibition" class="net">累计 {{ signed(run.coins - exhibitionPurse) }} 筹码</span>
        </div>
        <slot name="receipt" />
        <button v-if="!result" type="button" :disabled="busy" @click="choose('watch')">只看不押</button>
        <button v-if="!result && !board.final" type="button" :disabled="busy" @click="choose('skip')">跳过本场</button>
        <button
          v-if="!closed && (board.exhibition || !result || !board.final)"
          type="button"
          :disabled="busy"
          @click="choose('leave')"
        >
          {{ board.exhibition ? '离场清零' : '离开' }}
        </button>
      </footer>
    </div>
    <ArenaAlbum v-if="reading && album" :cards="album.cards.value" @close="reading = false" />
  </section>
</template>

<style scoped>
.arena-desk {
  position: absolute;
  inset: 0;
  isolation: isolate;
  container-type: size;
  background: #332531;
  color: white;
  font-variant-numeric: tabular-nums;
}
.backdrop {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -1;
}
.desk-layout {
  --gap: clamp(8px, 1.7cqh, 20px);
  --side: 3cqw;
  --desk-width: 62em;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  height: 100%;
  background: linear-gradient(#180f19b5, #25182144 32%, #200f1ace);
  font-size: clamp(14px, min(1.55cqw, 2.6cqh), 21px);
}
.desk-scroll,
footer {
  width: min(100%, var(--desk-width) + 2 * var(--side));
  padding-inline: var(--side);
}
.desk-scroll {
  overflow: auto;
  padding-block: var(--gap);
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(18em, 1fr);
  gap: var(--gap);
}
header,
footer,
.arena-info,
.call,
.balance,
.name,
.prop,
.punch,
.prize,
.verdict,
.arena-desk p {
  display: flex;
  align-items: center;
  gap: 0.5em;
}
header,
footer,
.call {
  text-shadow: 0 2px 4px #130d18;
}
header,
.call {
  grid-column: 1 / -1;
}
header,
footer {
  flex-wrap: wrap;
}
h2 {
  font-size: 1.5em;
  font-weight: 900;
  color: #ffedbe;
}
.balance,
.round {
  padding: 0.25em 0.75em;
  border: 1px solid #ffd69480;
  border-radius: 2em;
  background: #281b26da;
}
.balance {
  margin-left: auto;
  gap: 0.35em;
  color: #ffdd80;
}
.arena-desk button.album-open {
  display: inline-flex;
  align-items: center;
  gap: 0.38em;
  padding: 0.38em 0.7em;
  background: linear-gradient(#78412c, #48212a);
  color: #ffeab6;
  border-color: #f7c279;
  font-size: 0.9em;
}
.album-open b {
  font-size: 0.9em;
  color: #ffcd72;
}
.call {
  width: fit-content;
  max-width: 100%;
  border-radius: 12px;
  padding-right: 1em;
  border: 1px solid #e6b272;
  background: #261925e6;
}
.host {
  height: 4.7em;
  width: 5.5em;
  object-fit: contain;
  align-self: flex-end;
}
.call p {
  display: block;
  padding: 0.55em 0;
  white-space: pre-line;
}
.call p span {
  display: block;
  color: #ffdc87;
}
.mascot {
  flex: none;
  width: 4em;
  height: 4em;
  align-self: flex-end;
}
.draw,
.pair,
.stub,
.stakes,
.arena-result {
  display: grid;
  gap: var(--gap);
}
.draw {
  grid-template-rows: 1fr auto;
}
.pair {
  position: relative;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.versus {
  position: absolute;
  left: 50%;
  top: 32%;
  transform: translate(-50%, -50%) rotate(-8deg);
  font:
    italic 1000 2.1em/1 Arial,
    sans-serif;
  color: #ffe991;
  text-shadow:
    0 3px 0 #813713,
    0 4px 7px #28111b;
  pointer-events: none;
}
svg {
  width: 1.2em;
  height: 1.2em;
  flex: none;
}
.red {
  --ink: #57202a;
  --glow: #de4a31;
  --trim: #ff9985;
}
.blue {
  --ink: #143154;
  --glow: #267fbb;
  --trim: #8edbff;
}
.prop {
  --ink: #342350;
  --trim: #dcbdff;
}
.arena-desk .draw .arena-pick {
  position: relative;
  padding: 0.7em 1em;
  color: white;
  background: var(--ink);
  border: 2px solid var(--trim);
  border-radius: 12px;
  box-shadow: 0 0.3em 0.6em #1d0a1d4f;
  text-align: start;
  overflow-wrap: anywhere;
  opacity: 1;
}
.arena-desk .pair .arena-pick {
  display: grid;
  grid-template-rows: 1fr auto auto;
  align-content: start;
  gap: 0.2em;
}
.arena-desk .draw .arena-pick:is([aria-pressed='true'], :enabled:hover) {
  background: var(--ink);
  color: white;
  border-color: #fff6ad;
  box-shadow:
    inset 0 0 0 2px #ffb339,
    0 0 12px #ffb33980;
}
.fighter {
  display: grid;
  position: relative;
  min-height: clamp(6em, 22cqh, 12em);
  margin: -0.5em -0.8em 0.3em;
  overflow: hidden;
  border-radius: 8px;
  background: radial-gradient(ellipse at 50% 72%, var(--trim), var(--glow) 54%, transparent);
}
.fighter .partner-art {
  position: absolute;
  inset: 8% 18%;
}
.blue .partner-art {
  scale: -1 1;
}
.sealed {
  color: #ffecae;
  text-shadow: 0 4px 0 #8b5427;
  font:
    1000 4em/1 Georgia,
    serif;
  align-self: center;
  text-align: center;
}
.flag,
.odds,
.win-flag {
  background: var(--ink);
  position: absolute;
  padding: 0.18em 0.5em;
}
.flag {
  border-radius: 0 0 10px 0;
}
.odds,
.win-flag {
  right: 0;
  bottom: 0;
  font-size: 1.3em;
  color: #ffe994;
  border-radius: 10px 0 0;
}
.win-flag svg {
  display: inline;
  vertical-align: middle;
}
.name {
  flex-wrap: wrap;
}
.name b,
.prop strong {
  font-size: 1.24em;
}
.name small {
  color: var(--trim);
}
.clue {
  font-weight: 500;
  font-size: 0.92em;
}
.prop strong {
  color: #ffe994;
  white-space: nowrap;
  margin-left: auto;
}
.prop b {
  margin-right: 0.5em;
}
.stub {
  position: relative;
  align-content: space-between;
  color: #492517;
  border-radius: 8px;
  text-align: center;
  padding: 1em;
  box-shadow:
    inset 0 0 0 2px #ffd693,
    inset 0 0 0 5px #a65c2638,
    0 0.45em 0.95em #230b164a;
  background: linear-gradient(140deg, #fff4cf, #ffe5ac);
}
.punch {
  padding: 0 0.2em 0.75em;
  border-bottom: 2px dashed #8a461f66;
}
.punch b {
  margin-right: auto;
}
.punch span {
  width: 1.52em;
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border: 2px dashed #ab7247;
  border-radius: 50%;
  font-weight: 800;
  font-size: 0.94em;
}
.punch .punched {
  background: #42282a;
  border: 0;
  box-shadow: 0 2px #fffbdb;
}
.punch .gift {
  background: #a43522;
  border: 0;
  color: white;
}
.stakes {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4em;
}
.arena-desk .stub .arena-stake {
  padding: 0.4em 0.15em;
  line-height: 1.5;
  font-size: 0.95em;
  border-color: #b7894c;
  border-radius: 7px;
  background: #fff8e0;
  color: #582b1f;
}
.arena-stake small {
  white-space: nowrap;
}
.arena-stake span {
  display: block;
}
.arena-desk .stub .arena-stake:enabled:hover {
  background: #ffd785;
}
.arena-desk .stub .arena-stake:enabled[aria-pressed='true'] {
  background: #683020;
  color: #fff1bf;
  border-color: #71391d;
}
.receipt,
.arena-result {
  display: grid;
  gap: 0.4em;
}
.stub p {
  justify-content: space-between;
}
.stub strong {
  font-size: 1.32em;
  color: #9b2b0e;
}
.stub .prize {
  justify-content: center;
  font-size: 0.94em;
  font-weight: 800;
  color: #86320c;
}
.arena-desk .stub button.arena-confirm {
  font-size: 1.1em;
  font-weight: 900;
  background: linear-gradient(#ffeb83, #ffa530);
  border: 2px solid #a85a1d;
  box-shadow: 0 2px 0 #a85a1d;
  color: #38200c;
  padding: 0.46em;
  width: 100%;
  border-radius: 2em;
}
.arena-confirm:enabled:hover {
  filter: brightness(1.08);
}
.arena-desk .stub button:focus-visible {
  outline-color: #973b18;
}
.verdict {
  padding-bottom: 0.6em;
}
.verdict b {
  font-size: 1.25em;
}
.verdict strong {
  margin-left: auto;
  border: 0.18em double currentColor;
  padding: 0.12em 0.38em;
  transform: rotate(-7deg);
}
.verdict .lost,
.verdict .watched {
  color: #624940;
}
.total {
  border-top: 1px dashed #865128b3;
  padding: 0.75em 0;
}
footer {
  flex: none;
  justify-content: flex-end;
  padding-bottom: var(--gap);
}
footer > :slotted([role='alert']) {
  flex-basis: 100%;
  text-align: center;
}
.arena-info {
  flex: 1;
  min-width: 0;
  justify-content: space-between;
}
.net {
  white-space: nowrap;
  color: #ffdc87;
  font-weight: 800;
}
.preview {
  text-wrap: balance;
  background: #281b26da;
  padding: 0.3em 0.7em;
  border-radius: 6px;
}
.arena-desk footer > :deep(button:not(.gear)) {
  padding: 0.4em 1em;
  min-width: 44px;
}
@container (width < 790px) {
  .album-open b {
    display: none;
  }
  .arena-desk footer > :deep(button:not(.gear)) {
    padding-inline: 0.45em;
  }
}
@container (width < 620px) {
  .desk-layout {
    --desk-width: 28em;
  }
  .desk-scroll {
    grid-template-columns: minmax(0, 1fr);
  }
  header:has(.album-open) {
    display: grid;
    grid-auto-flow: column;
    grid-template-columns: 1fr auto auto;
    gap: 0.25em;
  }
  .round {
    justify-self: start;
  }
  .balance,
  .album-open {
    grid-row: span 2;
  }
  h2 {
    font-size: 1.15em;
  }
  .balance,
  .round {
    padding-inline: 0.4em;
    font-size: 0.88em;
  }
  .host {
    height: 3.7em;
    width: 4em;
  }
  .fighter {
    min-height: 5.9em;
  }
  .odds {
    font-size: 1em;
  }
  .arena-desk .draw .arena-pick {
    padding: 0.58em 0.85em;
  }
  .stub {
    padding: 0.85em;
    gap: 0.6em;
  }
  .punch {
    padding-bottom: 0.46em;
  }
  .receipt {
    grid-template-columns: auto auto;
    gap: 0.25em 0.8em;
    align-items: center;
  }
  .receipt p {
    flex-wrap: wrap;
    gap: 0.1em;
    justify-content: center;
  }
  .receipt .prize {
    grid-column: 1/-1;
  }
  .receipt strong {
    font-size: 1.1em;
  }
  footer {
    justify-content: center;
    gap: 0.35em;
  }
  footer:has(> button ~ button) .arena-info {
    flex-basis: 100%;
    font-size: 0.93em;
  }
  .arena-info > :only-child {
    margin-inline: auto;
  }
  .arena-desk footer > :deep(button:not(.gear, :only-of-type)) {
    flex: 1 0 auto;
    padding-inline: 0.15em;
  }
}
@container (width < 350px) {
  .desk-layout {
    font-size: 13px;
  }
}
@container (height < 490px) or ((width < 620px) and (height < 740px)) {
  .desk-layout {
    --gap: 6px;
    --side: 1.5cqw;
    line-height: 1.32;
  }
  h2 {
    font-size: 1.2em;
  }
  .fighter {
    min-height: 5em;
  }
  .host {
    width: 4em;
    height: 3em;
  }
  .stub {
    padding: 0.68em;
    gap: 0.45em;
  }
  .punch {
    padding-bottom: 0.3em;
  }
  .arena-desk .stub .arena-stake {
    padding-block: 0.16em;
  }
}
@container (width >= 620px) and (height < 490px) {
  .arena-desk .stub .arena-stake {
    min-height: 38px;
  }
  .arena-desk .stub .arena-confirm,
  .arena-desk footer:not(:has(.net)) button {
    min-height: 36px;
  }
}
@container (width >= 620px) and (height < 410px) {
  header {
    grid-column: 2;
    grid-row: 1;
  }
  header:has(.album-open) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.25em;
    text-align: center;
  }
  .album-open {
    grid-column: 2;
    grid-row: 1 / 3;
  }
  .album-open b {
    display: none;
  }
  header:has(.album-open) .balance {
    margin: auto;
  }
  header:has(.album-open) .round {
    padding-inline: 0.25em;
  }
  h2 {
    display: none;
  }
  .call {
    grid-column: 1;
    grid-row: 1;
  }
  .desk-layout {
    font-size: 13px;
  }
  .call p {
    padding-block: 0.25em;
  }
  .stub {
    gap: 0.27em;
  }
  .verdict,
  .total {
    padding: 0.15em 0;
  }
  .receipt,
  .arena-result {
    gap: 0.2em;
  }
}
@container (width >= 620px) and (height < 350px) {
  .desk-layout {
    --gap: 4px;
  }
  .arena-result {
    gap: 0;
  }
  .verdict strong {
    font-size: 1em;
  }
  .total {
    padding: 0.1em 0;
  }
}
</style>

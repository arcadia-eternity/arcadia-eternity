<script setup lang="ts">
import GameSettings from '@/components/battle/GameSettings.vue'
import { stats } from './labels'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import ExpeditionImage from './ExpeditionImage.vue'
import { computed, ref, watch } from 'vue'
import {
  canHatchEgg,
  createHatchery,
  pulls,
  capacity,
  hatchWins,
  type Egg,
  type ExpeditionContent,
  type Profile,
  type Machine,
} from '@arcadia-eternity/expedition'
import EggReveal, { type Reveal } from './EggReveal.vue'
import { newDraws } from './eggReveals'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ profile: Profile; content: ExpeditionContent; busy: boolean }>()
const emit = defineEmits<{ back: []; profile: [profile: Profile] }>()
const machine = ref<Machine>('moves')
const { draw, banner } = createHatchery(props.content)
const day = Math.floor(Date.now() / 86400000)
const featured = computed(() => props.content.family(banner(day, props.profile)).starter)
const names = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', special: '特殊' }
function eggName(egg: Egg) {
  const family = egg.target && props.content.find(egg.target)
  return (
    (family && !family.archived ? props.content.world!.name(family.starter) : names[egg.tier]) +
    '精元蛋' +
    (egg.focus ? ' · ' + stats[egg.focus] + '↑' : '')
  )
}
const free = computed(() => capacity - props.profile.eggs.length)
const queue = computed(() => [...props.profile.eggs].sort((a, b) => a.remaining - b.remaining))
const drawHint = computed(() => {
  if (props.busy) return '保存中…'
  if (!free.value) return '孵化舱已满'
  return Object.values(props.profile.tickets).some(Boolean) ? '每次消耗 1 张对应扭蛋券' : '战胜首领可获得扭蛋券'
})
const prizes = ref<Reveal[]>([])
// Profile changes are emitted only after the host has saved a draw. Loading an
// existing queue has no transition and never triggers another draw or reveal.
watch(
  () => props.profile.serial,
  (_, start) => {
    prizes.value = newDraws(props.profile, start).map(egg => ({
      tier: egg.tier,
      label: eggName(egg),
    }))
  },
)
</script>
<template>
  <section class="exp-screen hatchery">
    <EggReveal v-if="prizes.length" :results="prizes" @done="prizes = []" />
    <header :inert="!!prizes.length">
      <button @click="emit('back')">返回</button>
      <h2>精元扭蛋机</h2>
      <GameSettings />
    </header>
    <div class="egg-hall" :inert="!!prizes.length">
      <div class="egg-machine" :class="{ gold: machine === 'legendary' }">
        <div class="modes">
          <button :aria-pressed="machine === 'moves'" @click="machine = 'moves'">隐技提升</button>
          <button :aria-pressed="machine === 'legendary'" @click="machine = 'legendary'">传说提升</button>
        </div>
        <div class="stage">
          <div class="orbit" />
          <PartnerArt v-if="machine === 'legendary'" :species="featured" />
          <ExpeditionImage v-else class="egg-art" asset="egg" alt="" />
        </div>
        <div class="caption" aria-live="polite">
          {{ machine === 'legendary' ? '今日精选 · ' + content.world!.name(featured) : '孵出隐藏技能的概率提升' }}
        </div>
        <div class="tickets">
          <button
            v-for="(count, ticket) in pulls"
            :key="ticket"
            :disabled="busy || !!prizes.length || !draw.canExecute(profile, [machine, ticket, day])"
            @click="emit('profile', draw.execute(profile, [machine, ticket, day]))"
          >
            {{ count === 1 ? '单抽' : count + ' 连抽' }}
            <span
              ><ItemIcon :icon="rewardIcon('voucher.' + ticket)" />{{
                profile.tickets[ticket] && free < count ? '舱位不足' : '余 ' + profile.tickets[ticket] + ' 张'
              }}</span
            >
          </button>
        </div>
        <div class="hint" role="status">{{ drawHint }}</div>
      </div>
      <section class="incubator">
        <div class="summary">
          <h2>孵化舱</h2>
          <strong>{{ profile.eggs.length }} / {{ capacity }}</strong>
        </div>
        <div v-if="!queue.length" class="empty">
          <ExpeditionImage asset="egg" alt="" />
          <b>暂无精元蛋</b>
        </div>
        <ol v-else aria-label="孵化进度">
          <li v-for="egg in queue" :key="egg.serial" :class="egg.tier">
            <ExpeditionImage asset="egg" alt="" />
            <b>{{ eggName(egg) }}</b>
            <span v-if="canHatchEgg(content, profile, egg)">还需 {{ egg.remaining }} 胜</span>
            <span v-else>#{{ egg.serial + 1 }} 暂停孵化</span>
            <progress aria-label="孵化进度" :value="hatchWins[egg.tier] - egg.remaining" :max="hatchWins[egg.tier]" />
          </li>
        </ol>
        <div class="hint">每场胜利推进孵化进度</div>
      </section>
    </div>
  </section>
</template>
<style scoped>
.hatchery {
  background: linear-gradient(115deg, #06182be8, #123753ad 50%, #061629e6);
  grid-template-rows: auto minmax(0, 1fr);
  overflow: auto;
}
.hatchery header {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
}
header > button:first-child {
  justify-self: start;
}
header > :deep(.gear) {
  justify-self: end;
}
.hatchery header h2 {
  background: none;
}
.egg-hall {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(290px, 1fr);
  gap: 4cqw;
  width: min(100%, 1300px);
  margin-inline: auto;
  min-height: 340px;
}
.egg-machine {
  --light: #66f4ff;
  display: grid;
  grid-template-rows: auto 1fr auto auto auto;
  text-align: center;
  gap: clamp(6px, 1.7cqh, 18px);
}
.gold {
  --light: #ffda73;
}
.modes {
  display: flex;
  justify-self: center;
  padding: 4px;
  border-radius: 14px;
  background: #05162bd9;
}
.modes button {
  border-color: transparent;
  background: none;
  padding-inline: 3cqw;
}
.stage {
  position: relative;
  container-type: size;
  display: grid;
  place-items: center;
  isolation: isolate;
}
.orbit {
  position: absolute;
  z-index: -1;
  height: min(94cqh, 78cqw);
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--light) 35%, transparent);
  background: radial-gradient(circle, color-mix(in srgb, var(--light) 52%, transparent), transparent 70%);
  outline: 2px dashed color-mix(in srgb, var(--light) 20%, transparent);
  outline-offset: -7px;
}
.orbit::before,
.orbit::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  background: var(--light);
}
.orbit::before {
  inset: 23% auto auto 5%;
  width: 5%;
  aspect-ratio: 1;
  box-shadow: 0 0 14px var(--light);
}
.orbit::after {
  inset: 85% 6% -1%;
  border: 2px solid var(--light);
  background: #133d55;
  box-shadow:
    inset 0 0 12px var(--light),
    0 5px #092136,
    0 7px var(--light),
    0 12px 24px #061629;
}
.stage :is(.partner-art, .egg-art) {
  position: absolute;
  width: 85%;
  height: 78%;
  bottom: 13%;
  object-fit: contain;
  filter: drop-shadow(0 6px 10px #06162999);
}
.caption {
  color: var(--light);
  font-weight: 800;
  text-shadow: 0 2px 5px #031426;
}
.tickets {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1cqw;
}
.tickets button {
  display: grid;
  justify-items: center;
  padding: 8px 0;
  gap: 3px;
  font-size: 1.12em;
}
.tickets button:enabled {
  color: #432409;
  background: linear-gradient(#ffed94, #ffb444);
  border-color: #fff6bf;
  box-shadow: 0 3px #a45a18;
}
.tickets button:enabled:hover {
  filter: brightness(1.1);
}
.tickets button:enabled:active {
  transform: translateY(2px);
}
.tickets button:disabled {
  opacity: 1;
  color: #bdd0dd;
  background: #10263aed;
  border-color: #49637a;
}
.tickets span {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 0.78em;
}
.tickets .item-art {
  width: 1.45em;
  height: 1.45em;
}
.hint {
  text-align: center;
  color: #c6ddec;
  font-size: max(13px, 0.84em);
}
.incubator {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: #081a30ed;
  border: 1px solid #60839f;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 10px 30px #03122755;
}
.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #173954;
  padding: 1em;
}
.summary h2 {
  font-size: 1.16em;
}
.incubator .hint {
  padding: 1em;
  border-top: 1px solid #294159;
}
.empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 1em;
  color: #b7cede;
}
.empty img {
  height: clamp(54px, 12cqh, 108px);
  filter: grayscale(1);
  opacity: 0.4;
}
ol {
  overflow: auto;
  scrollbar-color: #568097 #0c1a30;
  margin: 0;
  padding: 0 1em;
}
li {
  --tier: #a9d6ed;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.42em 0.6em;
  padding: 1em 0;
  border-bottom: 1px solid #294159;
  color: var(--tier);
}
.rare {
  --tier: #42ebd4;
}
.epic {
  --tier: #d491ff;
}
.legendary {
  --tier: #ffda4f;
}
.special {
  --tier: #ff91a9;
}
li img {
  grid-row: span 2;
  width: 2em;
}
li span {
  font-size: 0.83em;
  color: #e4f2ff;
}
progress {
  grid-column: 2/-1;
  width: 100%;
  height: 7px;
  border: 0;
  border-radius: 8px;
  overflow: hidden;
  background: #294159;
  appearance: none;
}
progress::-webkit-progress-bar {
  background: #294159;
}
progress::-webkit-progress-value {
  background: var(--tier);
}
progress::-moz-progress-bar {
  background: var(--tier);
}
@container (height < 450px) and (width >= 650px) {
  .hatchery {
    padding: 6px 2%;
    gap: 5px;
  }
  .egg-hall {
    min-height: 280px;
    gap: 2cqw;
  }
  .egg-machine {
    gap: 4px;
  }
  .tickets button {
    padding: 4px 0;
  }
  .summary {
    padding: 0.6em;
  }
}
@container (width < 650px) or ((width < 750px) and (height >= 450px)) {
  .egg-hall {
    grid-template-columns: 100%;
    grid-template-rows: clamp(345px, 54cqh, 490px) minmax(210px, 1fr);
    gap: 16px;
  }
  .hatchery {
    grid-template-rows: auto auto;
  }
  .tickets button {
    font-size: 15px;
  }
}
</style>

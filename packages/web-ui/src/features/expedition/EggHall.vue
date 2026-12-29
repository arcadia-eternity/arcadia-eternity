<script setup lang="ts">
import GameSettings from '@/components/battle/GameSettings.vue'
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
  return (family ? props.content.world!.name(family.starter) : names[egg.tier]) + '精元蛋'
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
  <section class="exp-screen hatchery seer-scroll">
    <EggReveal v-if="prizes.length" :results="prizes" @done="prizes = []" />
    <header :inert="!!prizes.length">
      <button class="seer-glass" @click="emit('back')">返回</button>
      <h2 class="seer-title">精元扭蛋机</h2>
      <GameSettings />
    </header>
    <div class="egg-hall" :inert="!!prizes.length">
      <div class="egg-machine" :class="{ gold: machine === 'legendary' }">
        <div class="modes">
          <button class="seer-tab" :aria-pressed="machine === 'moves'" @click="machine = 'moves'">隐技提升</button>
          <button
            class="seer-tab seer-tab--gold"
            :aria-pressed="machine === 'legendary'"
            @click="machine = 'legendary'"
          >
            传说提升
          </button>
        </div>
        <div class="stage">
          <div class="orbit seer-cradle" aria-hidden="true"><div class="seer-radar"></div></div>
          <PartnerArt v-if="machine === 'legendary'" :species="featured" />
          <ExpeditionImage v-else class="egg-art" asset="egg" alt="" />
        </div>
        <div class="caption seer-beam" aria-live="polite">
          {{ machine === 'legendary' ? '今日精选 · ' + content.world!.name(featured) : '孵出隐藏技能的概率提升' }}
        </div>
        <div class="tickets">
          <button
            v-for="(count, ticket) in pulls"
            :key="ticket"
            class="seer-ticket"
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
      <section class="incubator seer-window seer-window--metal">
        <span class="seer-hex seer-hex--frame" aria-hidden="true"></span>
        <div class="summary">
          <h2><span class="seer-ticks" aria-hidden="true"></span>孵化舱</h2>
          <strong>{{ profile.eggs.length }} / {{ capacity }}</strong>
        </div>
        <div v-if="!queue.length" class="empty seer-scan">
          <div class="seer-radar seer-radar--segments"><ExpeditionImage asset="egg" alt="" /></div>
          <b>暂无精元蛋</b>
        </div>
        <ol v-else class="seer-scan seer-scroll" aria-label="孵化进度">
          <li v-for="egg in queue" :key="egg.serial" :class="egg.tier">
            <ExpeditionImage asset="egg" alt="" />
            <b>{{ eggName(egg) }}</b>
            <span v-if="canHatchEgg(content, profile, egg)">还需 {{ egg.remaining }} 胜</span>
            <span v-else>#{{ egg.serial + 1 }} 暂停孵化</span>
            <progress
              class="seer-progress"
              aria-label="孵化进度"
              :value="hatchWins[egg.tier] - egg.remaining"
              :max="hatchWins[egg.tier]"
            />
          </li>
        </ol>
        <div class="seer-notice">每场胜利推进孵化进度</div>
      </section>
    </div>
  </section>
</template>
<style scoped>
.exp-screen.hatchery {
  background: linear-gradient(110deg, #051022e6, #062244a8 47%, #020d1ce6);
  grid-template-rows: auto minmax(0, 1fr);
  overflow: auto;
  padding: clamp(10px, 2.6cqh, 26px) clamp(12px, 3.2cqw, 48px);
  gap: clamp(8px, 2cqh, 20px);
}
.hatchery > header {
  display: grid;
  grid-template-columns: 1fr minmax(0, 3fr) 1fr;
}
header > button:first-child {
  justify-self: start;
  min-height: 38px;
}
header > :deep(.gear) {
  justify-self: end;
}
.hatchery header h2.seer-title {
  background: none;
  padding: 0;
  font: clamp(19px, 2.1cqw, 30px)/1.3 var(--seer-title);
}
.egg-hall {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(290px, 1fr);
  gap: clamp(14px, 2.5cqw, 40px);
  width: min(100%, 1320px);
  margin-inline: auto;
  min-height: 340px;
}
.egg-machine {
  --light: var(--seer-light);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto auto;
  gap: clamp(5px, 1.4cqh, 14px);
  text-align: center;
  min-width: 0;
}
.gold {
  --light: var(--seer-gold);
}
.modes {
  display: flex;
  gap: 6px;
  justify-self: center;
  padding: 4px;
  border-radius: 8px;
  background: #030c1be0;
}
.modes .seer-tab {
  min-height: 36px;
  min-width: clamp(105px, 12cqw, 165px);
  font-size: clamp(15px, 1.35cqw, 19px);
}
.stage {
  position: relative;
  container-type: size;
  display: grid;
  place-items: center;
  isolation: isolate;
  overflow: hidden;
}
.orbit {
  --beam: var(--light);
  width: min(92cqh, 78cqw, 450px);
  display: grid;
  place-items: center;
}
.orbit .seer-radar {
  clip-path: inset(-6px -6px 13%);
  width: 87%;
  color: color-mix(in srgb, var(--light) 38%, transparent);
}
.orbit .seer-radar::after {
  content: '';
  position: absolute;
  left: calc(50% - 4px);
  top: -4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--light);
  box-shadow: 0 0 10px var(--light);
}
.stage :is(.partner-art, .egg-art) {
  position: absolute;
  width: min(65cqh, 63cqw, 325px);
  height: min(64cqh, 58cqw, 310px);
  top: 50%;
  left: 50%;
  transform: translate(-50%, -55%);
  object-fit: contain;
  filter: drop-shadow(0 4px 8px #041424bb);
}
.stage .egg-art {
  height: min(57cqh, 50cqw, 252px);
}
.caption.seer-beam {
  color: var(--light);
  font: clamp(15px, 1.4cqw, 20px)/1.3 var(--seer-title);
  text-shadow: 0 2px #00132c;
}
.tickets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(5px, 1cqw, 14px);
}
.tickets .item-art {
  width: 1.3em;
  height: 1.3em;
}
.hint {
  text-align: center;
  color: #c6ddec;
  font: clamp(13px, 1.06cqw, 16px)/1.45 var(--seer-body);
}
.incubator {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
  min-width: 0;
}
.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.85em;
  border-bottom: 1px solid var(--seer-rule);
}
.summary h2 {
  display: flex;
  gap: 9px;
  align-items: center;
  color: var(--seer-light);
  font: 1.15em/1.25 var(--seer-title);
}
.summary strong {
  font: 1.05em var(--seer-number);
}
.empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.7em;
  color: #a1c7da;
  --seer-scan-ink: #33e1ff0a;
}
.empty .seer-radar {
  width: clamp(52px, 16cqh, 135px);
  display: grid;
  place-items: center;
  color: #339cb773;
}
.empty img {
  width: 48%;
  height: 62%;
  object-fit: contain;
  filter: grayscale(1) sepia(0.8) hue-rotate(145deg) saturate(2);
  opacity: 0.63;
}
.empty b {
  font: 1em var(--seer-title);
}
ol {
  overflow: auto;
  margin: 0;
  padding: 0 0.85em;
  --seer-scan-ink: #33e1ff08;
}
li {
  --tier: #a9d6ed;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.42em 0.6em;
  padding: 0.8em 0;
  border-bottom: 1px solid var(--seer-rule);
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
.incubator progress {
  grid-column: 2/-1;
  color: var(--tier);
}
@container (height < 450px) and (width >= 650px) {
  .exp-screen.hatchery {
    padding: 5px 2%;
    gap: 5px;
  }
  .egg-hall {
    min-height: 257px;
    gap: 2cqw;
  }
  .egg-machine {
    gap: 4px;
  }
  .tickets .seer-ticket {
    padding: 4px 0;
    font-size: 15px;
    gap: 1px;
  }
  .modes .seer-tab {
    min-height: 30px;
  }
  .caption.seer-beam {
    padding-block: 3px;
  }
  .summary {
    padding: 0.6em;
  }
}
@container (width < 650px) or ((width < 750px) and (height >= 450px)) {
  .egg-hall {
    grid-template-columns: 100%;
    grid-template-rows: clamp(342px, 51cqh, 485px) minmax(200px, 1fr);
    gap: 12px;
  }
  .exp-screen.hatchery {
    grid-template-rows: auto minmax(554px, 1fr);
  }
  .tickets .seer-ticket {
    font-size: 15px;
  }
  .tickets .seer-ticket > span {
    font-size: 12px;
    gap: 2px;
  }
  .hatchery header h2.seer-title {
    gap: 3px;
  }
  .hatchery > header {
    grid-template-columns: 62px minmax(0, 1fr) 62px;
  }
  header > button:first-child {
    padding: 5px 12px;
  }
  .empty .seer-radar {
    width: clamp(48px, 10cqh, 88px);
  }
  .summary {
    padding: 8px;
  }
}
</style>

<script setup lang="ts">
import GameSettings from '@/components/battle/GameSettings.vue'
import ExpeditionImage from './ExpeditionImage.vue'
import { computed, ref, watch } from 'vue'
import {
  createHatchery,
  pulls,
  capacity,
  hatchWins,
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
const featured = computed(() => props.content.family(banner(day)).starter)
const names = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', special: '特殊' }
const prizes = ref<Reveal[]>([])
// Profile changes are emitted only after the host has saved a draw. Loading an
// existing queue has no transition and never triggers another draw or reveal.
watch(
  () => props.profile.serial,
  (_, start) => {
    prizes.value = newDraws(props.profile, start).map(egg => ({
      tier: egg.tier,
      label:
        (egg.target ? props.content.world!.name(props.content.family(egg.target).starter) : names[egg.tier]) + '精元蛋',
    }))
  },
)
</script>
<template>
  <section class="exp-screen">
    <EggReveal v-if="prizes.length" :results="prizes" @done="prizes = []" />
    <header :inert="!!prizes.length">
      <button @click="emit('back')">返回</button>
      <h2>精元扭蛋机</h2>
      <GameSettings />
      <strong>{{ profile.eggs.length }} / {{ capacity }}</strong>
    </header>
    <div class="egg-hall" :inert="!!prizes.length">
      <div class="egg-machine">
        <div class="exp-options">
          <button :aria-pressed="machine === 'moves'" @click="machine = 'moves'">隐技提升</button>
          <button :aria-pressed="machine === 'legendary'" @click="machine = 'legendary'">传说提升</button>
        </div>
        <PartnerArt v-if="machine === 'legendary'" :species="featured" />
        <ExpeditionImage v-else class="egg-art" asset="egg" alt="" />
        <strong v-if="machine === 'legendary'">{{ content.world!.name(featured) }}</strong>
        <div class="exp-options">
          <button
            v-for="(count, ticket) in pulls"
            :key="ticket"
            :disabled="busy || !!prizes.length || !draw.canExecute(profile, [machine, ticket, day])"
            @click="emit('profile', draw.execute(profile, [machine, ticket, day]))"
          >
            {{ count === 1 ? '单抽券' : count + ' 连券' }} <small>× {{ profile.tickets[ticket] }}</small>
          </button>
        </div>
      </div>
      <div class="incubator">
        <h2>孵化舱</h2>
        <p v-if="!profile.eggs.length">战胜首领可获得扭蛋券</p>
        <div v-for="egg in profile.eggs" :key="egg.serial">
          {{ egg.target ? content.world!.name(content.family(egg.target).starter) : names[egg.tier] }}精元蛋
          <progress :value="hatchWins[egg.tier] - egg.remaining" :max="hatchWins[egg.tier]"></progress>还需
          {{ egg.remaining }} 胜
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped>
.egg-art {
  height: 45%;
  min-height: 0;
  object-fit: contain;
  filter: drop-shadow(0 0 13px #ffca5788);
}
</style>

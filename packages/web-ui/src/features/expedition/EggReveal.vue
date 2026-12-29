<script setup lang="ts">
import { expeditionArt } from './expeditionArt'
import { useMediaImage } from '@/composition/useMediaImage'
import { computed, onMounted, onBeforeUnmount } from 'vue'
import type { Tier } from '@arcadia-eternity/expedition'
import { useGameSettingStore } from '@/stores/gameSetting'
import { usePreferredReducedMotion } from '@vueuse/core'
import PartnerArt from './PartnerArt.vue'

export interface Reveal {
  tier?: Tier
  label: string
  species?: string
  detail?: string
}
const props = defineProps<{ results: Reveal[]; hatching?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const preference = usePreferredReducedMotion()
const settings = useGameSettingStore()
const palette = { common: '#a9d6ed', rare: '#42ebd4', epic: '#d491ff', legendary: '#ffda4f', special: '#ff91a9' }
const { url: egg } = useMediaImage(() => expeditionArt('egg'))
const columns = computed(() => Math.ceil(Math.sqrt(props.results.length)))
let timer: ReturnType<typeof setTimeout>
onMounted(() => {
  timer = setTimeout(() => emit('done'), props.results.length > 1 ? 3500 : 2200)
})
onBeforeUnmount(() => clearTimeout(timer))
</script>
<template>
  <button
    class="reveal seer-scroll"
    type="button"
    :class="{ hatching, still: preference === 'reduce' || settings.battleMotion === 'reduced' }"
    @click="emit('done')"
    :aria-label="results.map(row => [row.label, row.detail].filter(Boolean).join(' · ')).join('、') + '，收起'"
  >
    <span class="awards" :style="{ '--count': columns }" aria-live="polite">
      <span
        v-for="(entry, i) in results"
        :key="i"
        class="award"
        :style="{ '--glow': entry.tier ? palette[entry.tier] : '#ffdb82', '--delay': Math.min(i, 24) * 32 + 'ms' }"
      >
        <span class="starburst" />
        <span class="shell" :style="{ '--egg-art': egg ? 'url(' + egg + ')' : undefined }">
          <span class="fragment top" />
          <span class="fragment bottom" />
        </span>
        <PartnerArt v-if="entry.species" :species="entry.species" />
        <span class="name"
          >{{ entry.label }}<small v-if="entry.detail">{{ entry.detail }}</small></span
        >
      </span>
    </span>
  </button>
</template>
<style scoped>
button.reveal,
button.reveal:hover:enabled {
  padding: 0;
  border-radius: 0;
  position: absolute;
  inset: 0;
  z-index: 200;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  overflow: auto;
  cursor: pointer;
  border: 0;
  background: radial-gradient(ellipse at center, #114373df, #061529f5 67%);
  container-type: size;
}
.awards {
  display: grid;
  grid-template-columns: repeat(var(--count), minmax(0, 1fr));
  width: min(90cqw, 102cqh);
  min-width: min(84cqw, calc(86px * var(--count)));
  gap: min(1cqw, 1cqh);
  margin-block: auto;
  padding-block: 5cqh;
}
.award {
  position: relative;
  display: grid;
  place-content: center;
  justify-items: center;
  min-height: 4rem;
  height: calc(84cqh / var(--count));
  max-height: min(350px, 70cqw);
  isolation: isolate;
  animation: drop 0.56s var(--delay) both;
}
.starburst,
.shell,
.partner-art {
  position: absolute;
  inset: 0 0 24%;
  margin: auto;
  height: 74%;
  aspect-ratio: 1;
  max-width: 100%;
}
.starburst {
  z-index: -1;
  background: repeating-conic-gradient(var(--glow) 0 6deg, transparent 7deg 22.5deg);
  mask-image: radial-gradient(circle, #000 0%, transparent 70%);
  animation: rays 2.1s var(--delay) both;
}
.shell {
  filter: drop-shadow(0 0 8px var(--glow));
}
.fragment {
  position: absolute;
  inset: 0;
  background: var(--egg-art, none) center / contain no-repeat;
}
.top {
  clip-path: polygon(0 0, 100% 0, 100% 51%, 74% 43%, 52% 58%, 28% 43%, 0 51%);
}
.bottom {
  clip-path: polygon(0 50%, 28% 42%, 52% 57%, 74% 42%, 100% 50%, 100% 100%, 0 100%);
}
.name {
  position: absolute;
  bottom: 3%;
  display: grid;
  font-size: clamp(0.75rem, calc(5.8cqh / var(--count)), 2.2rem);
  line-height: 1.25;
  color: var(--glow);
  font-weight: 900;
  text-shadow: 0 2px 3px #000;
  text-wrap: balance;
}
.name small {
  color: white;
  font-weight: 600;
  font-size: 0.65em;
}
.hatching .award {
  animation-name: shake;
}
.hatching .top {
  animation: crack 0.4s calc(var(--delay) + 0.48s) both;
}
.hatching .bottom {
  animation: crack 0.4s calc(var(--delay) + 0.48s) both;
  --lift: 40%;
}
.hatching .partner-art,
.hatching .name {
  animation: emerge 0.55s calc(var(--delay) + 0.53s) both;
}
.hatching .partner-art {
  filter: drop-shadow(0 0 9px #fefca561);
}
.still .award,
.still .award * {
  animation: none;
}
.still.hatching .shell {
  display: none;
}
.still .starburst {
  opacity: 0.2;
}
@keyframes drop {
  0% {
    opacity: 0;
    transform: translateY(-48%) rotate(-42deg);
  }
  59% {
    opacity: 1;
    transform: translateY(4%) rotate(7deg);
  }
  80% {
    transform: translateY(-5%) rotate(-3deg);
  }
  100% {
    transform: none;
  }
}
@keyframes shake {
  0%,
  100% {
    transform: rotate(0);
  }
  20%,
  60% {
    transform: rotate(-6deg);
  }
  40%,
  80% {
    transform: rotate(6deg);
  }
}
@keyframes rays {
  from {
    opacity: 0;
    transform: rotate(-14deg) scale(0.2);
  }
  36% {
    opacity: 0.7;
  }
  to {
    opacity: 0.22;
    transform: rotate(55deg) scale(1.6);
  }
}
@keyframes crack {
  to {
    opacity: 0;
    transform: translateY(var(--lift, -65%)) rotate(18deg);
  }
}
@keyframes emerge {
  0% {
    opacity: 0;
    scale: 0.2;
  }
  65% {
    opacity: 1;
    scale: 1.1;
  }
  100% {
    scale: 1;
  }
}
</style>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import ExpeditionImage from './ExpeditionImage.vue'
import { expeditionArt } from './expeditionArt'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import PartnerArt from './PartnerArt.vue'
import type { Scenery } from './roadScene'
import { usePreferredReducedMotion } from '@vueuse/core'
const settings = useGameSettingStore()
const props = defineProps<{
  scene: Scenery
  title: string
  text: string
  speakerName?: string
  lines?: readonly string[]
  conversation?: boolean
}>()
const line = ref(0)
const panel = ref<HTMLElement>()
onMounted(() => {
  if (props.conversation) panel.value?.focus()
})
async function turn(offset: number) {
  line.value += offset
  await nextTick()
  panel.value?.focus()
}
const pages = computed(() => [props.text, ...(props.lines ?? [])].filter(Boolean))
watch(pages, () => {
  line.value = 0
})
const { url } = useMediaImage(() =>
  props.scene.place
    ? expeditionArt(props.scene.place)
    : props.scene.backdrop
      ? battleScene(mediaEnvironment(), 'background', props.scene.backdrop)
      : undefined,
)
const motion = usePreferredReducedMotion()
const { url: aura } = useMediaImage(
  () => expeditionArt('aura-frames'),
  () => !!props.scene.mood && settings.battleMotion === 'standard' && motion.value === 'no-preference',
)
</script>
<template>
  <div
    ref="panel"
    class="vignette"
    :tabindex="conversation ? -1 : undefined"
    :role="conversation ? 'region' : undefined"
    :aria-label="conversation ? title : undefined"
    :class="[
      scene.mood,
      { conversation, illustrated: scene.actor || scene.species, animated: settings.battleMotion === 'standard' },
    ]"
  >
    <img v-if="url" class="setting" :src="url" alt="" />
    <span v-if="aura" class="radiance" :style="{ backgroundImage: 'url(' + aura + ')' }" aria-hidden="true" />
    <ExpeditionImage v-if="scene.actor" class="speaker" :asset="scene.actor" alt="" />
    <PartnerArt v-else-if="scene.species" class="speaker" :species="scene.species" />
    <div class="dialogue">
      <ExpeditionImage v-if="scene.prop" class="relic" :asset="scene.prop" alt="" />
      <div class="dialogue-copy">
        <h3>{{ title }}</h3>
        <span v-if="speakerName" class="nameplate">{{ speakerName }}</span>
        <p v-if="pages.length" aria-live="polite">{{ pages[line] }}</p>
        <div v-if="pages.length > 1" class="dialogue-nav">
          <button type="button" :disabled="line === 0" @click="turn(-1)">上一句</button>
          <button v-if="line < pages.length - 1" type="button" @click="turn(1)">下一句</button>
        </div>
        <template v-if="line >= pages.length - 1">
          <slot name="conditions" />
          <slot />
        </template>
      </div>
    </div>
  </div>
</template>
<style scoped>
.vignette {
  --accent: #86faff;
  --ink: #081d38;
  display: flex;
  align-items: center;
  isolation: isolate;
  position: relative;
  overflow: hidden;
  width: 100%;
  min-height: clamp(108px, 18cqh, 224px);
  background: var(--ink);
  border-block: 1px solid color-mix(in srgb, var(--accent) 65%, transparent);
}
.vignette.gold {
  --accent: #ffe483;
  --ink: #1c2136;
}
.vignette.dusk {
  --accent: #f8bdff;
  --ink: #1c1035;
}
.setting {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 46%;
  inset: 0;
  z-index: -3;
}
.vignette:before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    linear-gradient(100deg, var(--ink), color-mix(in srgb, var(--ink) 81%, transparent) 43%, transparent 85%),
    linear-gradient(0deg, #07132577, transparent 70%);
  z-index: -2;
}
.dialogue {
  display: flex;
  gap: 0.8em;
  align-items: center;
  width: 75%;
  color: white;
  text-shadow:
    0 2px 4px #07121e,
    0 0 8px #07121e;
  padding: 1em 1.6em;
  z-index: 1;
}
.relic {
  width: clamp(42px, 6cqw, 74px);
  aspect-ratio: 1;
  object-fit: contain;
  flex: none;
  filter: drop-shadow(0 0 9px #a2dbff77);
}
h3 {
  font-size: 1.35em;
  font-weight: 900;
  color: var(--accent);
  margin-bottom: 0.15em;
}
.speaker {
  position: absolute;
  height: 94%;
  width: 26%;
  top: 5%;
  right: 3%;
  object-fit: contain;
  filter: drop-shadow(0 6px 8px #05071585);
}
.radiance {
  position: absolute;
  height: 170%;
  aspect-ratio: 210 / 209;
  background-repeat: no-repeat;
  background-size: 1000% 100%;
  animation: aura-frames 1.2s steps(9) 2 forwards;
  left: 84%;
  top: 50%;
  transform: translate(-50%, -50%);
  mix-blend-mode: screen;
  opacity: 0.64;
}
.dusk .radiance {
  filter: hue-rotate(222deg);
}
.storm .radiance {
  filter: hue-rotate(146deg);
}
@keyframes aura-frames {
  0% {
    background-position-x: 0%;
  }
  90%,
  100% {
    background-position-x: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .radiance {
    display: none;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .animated .speaker {
    animation: enter 0.37s ease-out;
  }
  .animated .setting {
    animation: pan 2.6s ease-out;
  }
  .animated .relic {
    animation: surface 0.45s ease-out;
  }
  .animated.storm:after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 50%, #e5fbff);
    opacity: 0;
    animation: bolt 0.5s ease-out;
  }
}
@keyframes enter {
  from {
    transform: translateX(14%);
    opacity: 0;
  }
}
@keyframes surface {
  from {
    transform: translateY(22%) rotate(-13deg);
    opacity: 0;
  }
}
@keyframes pan {
  from {
    transform: scale(1.05);
  }
}
@keyframes bolt {
  15%,
  60% {
    opacity: 0.48;
  }
  32%,
  90% {
    opacity: 0;
  }
}
@container (width < 640px) {
  .vignette {
    min-height: 96px;
  }
  .dialogue {
    width: 100%;
    padding: 0.8em;
    gap: 0.5em;
    font-size: 0.94em;
  }
  .illustrated .dialogue {
    width: 75%;
  }
  .speaker {
    right: 1%;
  }
  h3 {
    font-size: 1.18em;
  }
}
@container (height<460px) {
  .vignette {
    min-height: 72px;
  }
  .dialogue {
    padding: 0.45em 0.75em;
  }
  h3 {
    font-size: 1.1em;
  }
}

.conversation {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  box-sizing: border-box;
  padding: clamp(10px, 3cqw, 48px);
  border: 0;
  outline: none;
}
.conversation::before {
  background: linear-gradient(0deg, #071325, #07132555 43%, transparent 76%);
}
.conversation .speaker {
  top: 4%;
  right: 10%;
  width: min(52%, 600px);
  height: 70%;
}
.conversation .dialogue {
  box-sizing: border-box;
  width: min(100%, 960px);
  max-height: 80%;
  overflow: auto;
  overscroll-behavior: contain;
  padding: clamp(12px, 2.5cqw, 30px);
  align-items: start;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  border-radius: 12px;
  background: #081625f2;
  box-shadow: 0 10px 36px #0008;
}
@container (width < 640px) {
  .conversation .speaker {
    right: 10%;
    width: 80%;
    height: 62%;
  }
}
.dialogue-copy {
  min-width: 0;
  flex: 1;
}
.nameplate {
  display: inline-block;
  color: var(--accent);
  font-weight: 800;
  margin-block: 0.1em 0.35em;
}
.dialogue-copy p {
  margin: 0;
}
.dialogue-nav {
  display: flex;
  gap: 0.4em;
  margin-block-start: 0.45em;
}
</style>

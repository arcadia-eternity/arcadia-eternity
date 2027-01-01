<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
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
  cast?: readonly string[]
  title: string
  text: string
  speakerName?: string
  lines?: readonly string[]
  interactive?: boolean
  fullscreen?: boolean
  showOptionsImmediately?: boolean
}>()
const cast = computed(() => props.cast ?? props.scene.cast ?? (props.scene.species ? [props.scene.species] : []))
const actors = computed(() => [...(props.scene.companions ?? []), ...(props.scene.actor ? [props.scene.actor] : [])])
const framed = computed(() => props.fullscreen && props.scene.focusX !== undefined)
const ensemble = computed(() => {
  const count = actors.value.length + cast.value.length
  return count > 1 || (framed.value && count === 1)
})
function portraitStyle(id: string, index: number) {
  const layout = props.scene.portraits?.[id]
  const left = layout?.facing ? layout.facing === 'left' : index >= (actors.value.length + cast.value.length) / 2
  // Mirror the slot, keeping the package's source-direction correction on the image.
  return { scale: left ? '-1 1' : '1', height: (layout?.scale ?? 1) * 100 + '%' }
}
const line = ref(0)
const panel = ref<HTMLElement>()
onMounted(() => {
  if (props.interactive) panel.value?.focus({ preventScroll: true })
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
    :tabindex="interactive ? -1 : undefined"
    :role="interactive ? 'region' : undefined"
    :aria-label="interactive ? title : undefined"
    :class="[
      scene.mood,
      {
        fullscreen,
        framed,
        ensemble,
        illustrated: actors.length || cast.length,
        animated: settings.battleMotion === 'standard',
      },
    ]"
  >
    <img
      v-if="url"
      class="setting"
      :style="framed ? { objectPosition: scene.focusX + '% 46%' } : undefined"
      :src="url"
      alt=""
    />
    <span v-if="aura" class="radiance" :style="{ backgroundImage: 'url(' + aura + ')' }" aria-hidden="true" />
    <div v-if="ensemble" class="portraits">
      <ExpeditionImage
        v-for="(actor, index) in actors"
        :style="portraitStyle(actor, index)"
        :key="actor"
        class="speaker"
        :asset="actor"
        alt=""
      />
      <PartnerArt
        v-for="(species, index) in cast"
        :style="portraitStyle(species, actors.length + index)"
        :key="species + '/' + index"
        class="speaker"
        :species="species"
      />
    </div>
    <ExpeditionImage v-else-if="actors.length" class="speaker" :asset="actors[0]" alt="" />
    <PartnerArt v-else-if="cast.length" class="speaker" :species="cast[0]" />
    <div class="dialogue">
      <ExpeditionImage v-if="scene.prop && !framed" class="relic" :asset="scene.prop" alt="" />
      <div class="dialogue-copy" :class="{ 'seer-window seer-window--metal': fullscreen }">
        <ExpeditionImage v-if="scene.prop && framed" class="relic" :asset="scene.prop" alt="" />
        <h3>{{ title }}</h3>
        <span v-if="speakerName" class="nameplate">{{ speakerName }}</span>
        <p v-if="pages.length" aria-live="polite">{{ pages[line] }}</p>
        <div v-if="pages.length > 1" class="dialogue-nav">
          <button class="seer-btn seer-btn--clear" type="button" :disabled="line === 0" @click="turn(-1)">
            上一句
          </button>
          <SeerButton v-if="line < pages.length - 1" variant="reflect" @click="turn(1)">
            下一句
          </SeerButton>
        </div>
        <template v-if="showOptionsImmediately || line >= pages.length - 1">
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
  .animated .portraits .speaker {
    animation-name: appear;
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
@keyframes appear {
  from {
    opacity: 0;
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

.fullscreen.vignette {
  min-height: 100%;
  border: 0;
  align-items: flex-end;
}
.fullscreen .speaker {
  height: 64%;
  width: min(64%, 580px);
  top: 0;
  right: 4%;
}
.portraits {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  gap: 2%;
  width: 100%;
  min-height: 120px;
  padding-inline: 4%;
}
.portraits .speaker {
  position: static;
  flex: 0 1 auto;
  width: auto;
  min-width: 0;
  object-position: bottom;
}
.portraits .partner-art {
  display: flex;
}
.portraits :deep(.partner-art img) {
  width: auto;
  min-width: 0;
  max-width: none;
  object-position: bottom;
}
.ensemble.vignette {
  display: grid;
  grid-template-rows: minmax(120px, 1fr) auto;
  align-items: stretch;
}
.ensemble .dialogue {
  width: 100%;
}
.ensemble .portraits {
  height: 100%;
  contain: size;
}
.fullscreen .dialogue {
  width: 100%;
  padding: clamp(16px, 4vw, 64px);
  background: linear-gradient(0deg, var(--ink) 50%, transparent);
}
.fullscreen .dialogue-copy {
  width: min(100%, 840px);
  margin-inline: auto;
  padding: clamp(12px, 2vw, 24px);
  --seer-surface: #040e1a;
  background: var(--seer-wash), repeating-linear-gradient(transparent 0 10px, #2edfff10 10px 11px), var(--seer-surface);
}
.fullscreen h3 {
  font: 1.38em/1.35 var(--seer-title);
  text-shadow: 0 2px #06374a;
}
.framed:before {
  background: linear-gradient(0deg, var(--ink), transparent 75%), color-mix(in srgb, var(--ink) 18%, transparent);
}
.framed.dusk:before {
  background:
    radial-gradient(ellipse at 50% 35%, transparent 8%, #120e39a8 72%), linear-gradient(0deg, var(--ink), transparent);
}
.framed .relic {
  float: right;
  margin-inline-start: 0.6em;
}
.framed .radiance {
  height: min(135%, 98vw);
  left: 50%;
  top: 35%;
}
.framed .portraits {
  align-self: center;
  height: min(90%, 420px, 64vw);
  min-height: 0;
}
@media (orientation: portrait) {
  .framed .portraits {
    height: min(90%, 52vw);
  }
  .framed .portraits:has(> :only-child) {
    height: min(90%, 76vw);
  }
}
@media (orientation: landscape) and (max-height: 520px) {
  .framed.ensemble {
    grid-template-rows: minmax(68px, 1fr) auto;
  }
  .framed .dialogue {
    padding: 6px 12px;
  }
  .framed .dialogue-copy {
    padding: 8px 12px;
  }
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Box, Grid } from '@element-plus/icons-vue'
import { ElIcon } from 'element-plus'

const props = defineProps<{ id: string; kind: string; src?: string; thumbnail?: string; size?: 'card' | 'hero' }>()
const image = ref<HTMLImageElement>()
const failed = ref(false)
// Anonymous image requests omit cross-origin credentials. Skip same-origin URLs as well.
const imageUrl = computed(() => {
  if (props.thumbnail?.startsWith('blob:')) return props.thumbnail
  const url = props.src && URL.parse(props.src)
  if (url && url.protocol === 'https:' && !url.username && !url.password && url.origin !== window.location.origin) {
    return url.href
  }
  return undefined
})

watch([() => props.id, imageUrl], () => {
  failed.value = false
})

function onImageError(event: Event) {
  if (event.currentTarget === image.value) failed.value = true
}

const hue = computed(() => {
  let hash = 0
  for (const char of props.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 360
})
</script>

<template>
  <span class="workshop-cover" :class="size ?? 'card'" :style="{ '--hue': hue }" aria-hidden="true">
    <img
      v-if="imageUrl && !failed"
      :key="`${id}:${imageUrl}`"
      ref="image"
      :loading="size === 'hero' ? 'eager' : 'lazy'"
      decoding="async"
      :crossorigin="thumbnail ? undefined : 'anonymous'"
      referrerpolicy="no-referrer"
      alt=""
      @error="onImageError"
      :src="imageUrl"
    />
    <span v-else class="fallback">
      <ElIcon class="kind"><Grid v-if="kind === 'environment'" /><Box v-else /></ElIcon>
    </span>
  </span>
</template>

<style scoped>
.workshop-cover {
  position: relative;
  display: block;
  overflow: hidden;
  background:
    radial-gradient(circle at 78% 18%, hsl(calc(var(--hue) + 40) 85% 72% / 0.55), transparent 46%),
    linear-gradient(135deg, hsl(var(--hue) 62% 46%), hsl(calc(var(--hue) + 28) 70% 30%));
  color: #fff;
}
.workshop-cover img,
.fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.workshop-cover img {
  display: block;
  object-fit: cover;
}
.card {
  aspect-ratio: 16 / 7;
}
.hero {
  aspect-ratio: 16 / 6;
  border-radius: 12px;
}
.fallback {
  display: grid;
  place-items: center;
  background:
    repeating-linear-gradient(135deg, rgb(255 255 255 / 0.08) 0 1px, transparent 1px 20px),
    radial-gradient(
      circle at center,
      transparent 0 34px,
      rgb(255 255 255 / 0.18) 35px 36px,
      transparent 37px 56px,
      rgb(255 255 255 / 0.12) 57px 58px,
      transparent 59px
    );
}
.kind {
  width: 54px;
  height: 54px;
  border: 1px solid rgb(255 255 255 / 0.3);
  border-radius: 16px;
  background: rgb(0 0 0 / 0.12);
  font-size: 27px;
}
</style>

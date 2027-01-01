<script setup lang="ts">
import { selectedSkin } from '@/services/skins'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { ref, computed, watch, onMounted } from 'vue'
import { useMediaImage } from '@/composition/useMediaImage'
import type { SpeciesSchemaType } from '@arcadia-eternity/schema'

const props = withDefaults(
  defineProps<{
    skinId?: string
    originalSpeciesId?: string
    id?: number
    species?: Partial<SpeciesSchemaType>
    reverse?: boolean
    isUnknown?: boolean
  }>(),
  {
    id: 999,
    reverse: false,
    isUnknown: false,
  },
)

const imageFailed = ref(false)

const override = computed(() => selectedSkin(props.species?.id, props.skinId, props.originalSpeciesId)?.icon)
const broken = ref('')
const petIconUrl = computed(() =>
  override.value && override.value !== broken.value
    ? override.value
    : typeof props.species?.presentation?.icon === 'string'
      ? officialAssetUrl(props.species.presentation.icon)
      : undefined,
)

const { url: sourceUrl, error: sourceError } = useMediaImage(
  () => petIconUrl.value,
  () => !props.isUnknown,
)
const effectiveUrl = ref(sourceUrl.value)
const placeholder = computed(() => props.isUnknown || imageFailed.value || !petIconUrl.value)

function checkImage() {
  // 如果明确标记为未知，直接使用未知图标
  if (props.isUnknown) {
    imageFailed.value = true
    return
  }

  const img = new Image()
  const expected = sourceUrl.value
  if (!expected) {
    effectiveUrl.value = ''
    return
  }
  img.src = expected
  img.onload = () => {
    if (sourceUrl.value !== expected) return
    imageFailed.value = false
    effectiveUrl.value = expected
  }
  img.onerror = () => {
    if (sourceUrl.value !== expected) return
    if (override.value && override.value === petIconUrl.value) broken.value = override.value
    else imageFailed.value = true
  }
}

onMounted(checkImage)
watch(sourceUrl, checkImage)
watch(sourceError, error => {
  if (error && override.value && petIconUrl.value === override.value) broken.value = override.value
  else if (error) imageFailed.value = true
})
watch(() => props.isUnknown, checkImage)
</script>

<template>
  <div
    :style="{ backgroundImage: placeholder ? undefined : `url(${effectiveUrl})` }"
    :aria-label="`Pet icon ${id}`"
    role="img"
    class="pet-icon"
    :class="{ reverse, 'seer-unknown-pet': placeholder }"
  />
</template>

<style scoped>
.pet-icon {
  background-size: contain;
  background-position: center;
  background-repeat: no-repeat;
}

.pet-icon.reverse {
  transform: scaleX(-1);
}
</style>

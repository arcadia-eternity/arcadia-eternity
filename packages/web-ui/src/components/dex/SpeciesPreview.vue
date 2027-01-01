<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { SpeciesSchemaType } from '@arcadia-eternity/schema'
import SeerSelect from '@/components/SeerSelect.vue'
import SkinPreview from '@/components/team/SkinPreview.vue'
import { skinsForSpecies } from '@/services/skins'

const props = defineProps<{ species: SpeciesSchemaType }>()
const skinKey = ref('')
const skinOptions = computed(() => skinsForSpecies(props.species.id, { includeForms: true }))
const previewSkin = computed(() => skinOptions.value.find(({ skin }) => skin.key === skinKey.value)?.skin)
watch(
  () => props.species.id,
  () => {
    skinKey.value = ''
  },
)
</script>

<template>
  <div class="min-w-0 space-y-3">
    <label v-if="skinOptions.length" class="flex items-center gap-3 text-sm text-(--seer-text)">
      皮肤
      <SeerSelect v-model="skinKey" class="min-w-0 flex-1">
        <option value="">默认皮肤</option>
        <option v-for="{ skin } in skinOptions" :key="skin.key" :value="skin.key">{{ skin.name }}</option>
      </SeerSelect>
    </label>
    <SkinPreview :species="species" :skin="previewSkin" />
  </div>
</template>

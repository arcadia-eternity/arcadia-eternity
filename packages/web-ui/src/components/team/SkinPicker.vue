<script setup lang="ts">
import { computed } from 'vue'
import type { PetSchemaType, SpeciesSchemaType } from '@arcadia-eternity/schema'
import { installedSkins, showSkins, skinError } from '@/services/skins'
import SkinPreview from './SkinPreview.vue'
import PetIcon from '../PetIcon.vue'
const props = defineProps<{ pet: PetSchemaType; species?: SpeciesSchemaType }>()
const emit = defineEmits<{ select: [key?: string] }>()
const options = computed(() =>
  installedSkins.value.flatMap(pack =>
    pack.skins.filter(skin => skin.species === props.pet.species).map(skin => ({ skin, bundled: pack.bundled })),
  ),
)
const selected = computed(() => options.value.find(({ skin }) => skin.key === props.pet.skinId)?.skin)
</script>
<template>
  <section class="appearance">
    <header>
      <h3>外观</h3>
      <el-switch v-model="showSkins" active-text="对战显示自定义皮肤" />
    </header>
    <slot />
    <el-alert v-if="skinError" :title="skinError" type="warning" />
    <el-alert v-if="pet.skinId && !selected" :title="'未安装 · ' + pet.skinId" type="warning" :closable="false" />
    <SkinPreview :species="species" :skin="selected" />
    <div class="options">
      <button type="button" :aria-pressed="!pet.skinId" @click="emit('select')">
        <PetIcon :species="species" :id="species?.num" class="size-12" /><span
          >默认皮肤<small>{{ pet.species.includes(':') ? pet.species.split(':')[0] : '基础包' }}</small></span
        >
      </button>
      <button
        v-for="{ skin: item, bundled } in options"
        :key="item.key"
        type="button"
        :aria-pressed="item.key === pet.skinId"
        @click="emit('select', item.key)"
      >
        <PetIcon :species="species" :id="species?.num" :skin-id="item.key" class="size-12" /><span
          >{{ item.name }}<small>{{ bundled ? '随环境 · ' : '' }}{{ item.source }} · {{ item.version }}</small></span
        >
      </button>
    </div>
    <router-link class="text-sm text-(--el-color-primary)" to="/workshop?skins=1">工坊皮肤库</router-link>
  </section>
</template>
<style scoped>
.appearance {
  display: grid;
  gap: 16px;
  padding: 18px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
}
header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  font-weight: 600;
}
.options {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
}
button {
  display: grid;
  grid-template-columns: 48px 1fr;
  gap: 10px;
  align-items: center;
  text-align: left;
  cursor: pointer;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  padding: 10px;
  overflow-wrap: anywhere;
}
button[aria-pressed='true'] {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary);
}
small {
  display: block;
  color: var(--el-text-color-regular);
}
</style>

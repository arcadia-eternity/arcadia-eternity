<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
defineProps<{
  card: {
    first: { id: string; family?: string; rarity?: string }
    name: string
    rarity: string
    detail?: string
    isUnlocked: boolean
  }
  selected?: boolean
}>()
const emit = defineEmits<{ select: [] }>()
</script>
<template>
  <button
    type="button"
    v-if="card.isUnlocked"
    class="seer-slot seer-inventory-slot seer-rarity-frame"
    :class="card.first.rarity"
    :aria-pressed="selected"
    @click="emit('select')"
  >
    <ItemIcon :icon="rewardIcon(card.first.id, card.first.family)" />
    <div class="slot-description">
      <strong>{{ card.name }}</strong><small>{{ card.rarity }}</small>
      <p v-if="card.detail">{{ card.detail }}</p>
    </div>
  </button>
  <div v-else class="sealed seer-inventory-slot">
    <span class="seer-locked-item" aria-hidden="true"></span>
    <span class="slot-description">未解锁</span>
  </div>
</template>
<style scoped>
.seer-inventory-slot {
  width: 100%;
  padding: 0;
}
.seer-inventory-slot .item-art {
  width: 70%;
  height: 70%;
}
.sealed {
  --tint: #40677c;
  box-shadow: inset 0 1px #2d4959;
  background: var(--seer-sheen), #040f1e;
}
.sealed .seer-locked-item {
  width: 58%;
}
.slot-description {
  position: absolute;
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
</style>

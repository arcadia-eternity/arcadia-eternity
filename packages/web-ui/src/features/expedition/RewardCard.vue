<script setup lang="ts">
import type { Capsule, Rarity } from '@arcadia-eternity/expedition'
import type { ItemIcon as Art } from './itemArt'
import ItemIcon from './ItemIcon.vue'
import CapsuleArt from './CapsuleArt.vue'
import { rarities } from './labels'

defineProps<{
  reward: {
    from: 'free' | 'shop' | 'supply'
    rarity: Rarity
    art: Art
    capsule?: Capsule
    name: string
    effect?: string
    disabled?: boolean
    target?: string
    natureDetail?: string
    price?: number | string
  }
  refined?: boolean
  treasure?: boolean
}>()
</script>
<template>
  <button
    class="seer-slot seer-reward-card seer-rarity-frame"
    :class="reward.rarity"
    :disabled="reward.disabled"
    type="button"
    :data-source="reward.from"
  >
    <span class="reward-art seer-inventory-slot" aria-hidden="true">
      <CapsuleArt v-if="reward.capsule" :item="reward.capsule" class="art" />
      <ItemIcon v-else :icon="reward.art" class="art item-icon" />
    </span>
    <span class="reward-copy">
      <em>{{ rarities[reward.rarity] }}{{ refined ? ' · 精炼 ↑' : '' }}{{ treasure ? ' · 挖宝，重抽后消失' : '' }}</em>
      <b>{{ reward.name }}</b><small v-if="reward.effect">{{ reward.effect }}</small>
      <small v-if="reward.natureDetail">{{ reward.natureDetail }}</small>
      <small v-if="reward.target">{{ reward.target }}</small>
      <strong v-if="typeof reward.price === 'number'" class="seer-currency">{{ reward.price }} 赛尔豆</strong
      ><strong v-else-if="reward.price">{{ reward.price }}</strong>
    </span>
  </button>
</template>
<style scoped>
.seer-reward-card {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  overflow-wrap: anywhere;
}
.reward-art {
  display: grid;
  place-items: center;
  width: 3.2em;
  height: 3.2em;
  flex: none;
  color: var(--tint);
}
.seer-slot.seer-reward-card {
  min-height: 76px;
  padding: 0.56em 0.65em;
  gap: 0.65em;
  border-color: #375c71;
  font-size: 1em;
}
.seer-slot.seer-reward-card:hover:enabled {
  border-color: var(--tint);
}
.seer-slot.seer-reward-card:disabled {
  opacity: 0.65;
}
.seer-slot.seer-reward-card:disabled .reward-art {
  filter: grayscale(0.85);
}
.seer-reward-card .reward-copy small {
  font: 0.88em/1.35 var(--seer-body);
  color: #c0dcea;
}
.seer-reward-card[data-source='free'] .reward-art {
  width: 3.7em;
  height: 3.7em;
}
.seer-reward-card[data-source='free'] .art {
  width: 2.9em;
  height: 2.9em;
}
.seer-reward-card em {
  color: var(--tint);
  font-style: normal;
  font-size: 0.78em;
}
.seer-reward-card strong {
  display: block;
}
.seer-reward-card b {
  display: block;
  font: 1.08em/1.35 var(--seer-title);
}
.seer-reward-card .art {
  width: 2.4em;
  height: 2.4em;
}
.seer-reward-card .item-icon {
  object-fit: contain;
  filter: drop-shadow(0 2px 3px #0009);
}
.reward-copy {
  display: grid;
  min-width: 0;
  overflow-wrap: anywhere;
}
.seer-reward-card:disabled {
  pointer-events: none;
}
@container (width < 800px) {
  .seer-reward-card .art {
    width: 2em;
    height: 2em;
  }
}
@container (width >=780px) and (width <1100px) {
  .seer-slot.seer-reward-card {
    font-size: 0.92em;
  }
}
@container (360px <= width < 540px) {
  .seer-slot.seer-reward-card {
    font-size: 0.92em;
    padding: 0.55em 0.4em;
    gap: 0.36em;
    flex-direction: column;
    text-align: center;
    justify-content: flex-start;
  }
  .seer-reward-card .reward-art {
    width: 3em;
    height: 3em;
  }
  .seer-reward-card .art {
    width: 2.5em;
    height: 2.5em;
  }
  .seer-reward-card .reward-copy small {
    font-size: 0.95em;
  }
}
</style>

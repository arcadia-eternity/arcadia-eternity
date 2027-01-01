<script setup lang="ts">
import SeerDigits from '@/components/SeerDigits.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import PartnerArt from './PartnerArt.vue'
import type { effectiveElements } from '@arcadia-eternity/const'
defineProps<{
  species: string
  number: number
  name: string
  elements: ReturnType<typeof effectiveElements>
  entry?: { captured: number; hatched: number; candy: number }
}>()
</script>
<template>
  <div class="seer-display book-case">
    <h2>
      <small class="book-number"><SeerDigits tone="cyan" :value="String(number).padStart(4, '0')" /></small>
      <span><ElementIcon v-for="kind in elements" :key="kind" :element="kind" aria-hidden="true" />{{ name }}</span>
    </h2>
    <div class="book-stage seer-pedestal">
      <div class="seer-radar seer-radar--segments" aria-hidden="true"></div>
      <PartnerArt :species="species" />
    </div>
    <div v-if="entry" class="book-tally">
      <span
        >捕捉 <b>{{ entry.captured }}</b></span
      ><span
        >孵化 <b>{{ entry.hatched }}</b></span
      ><span
        >糖果 <b>{{ entry.candy }}</b></span
      >
    </div>
  </div>
</template>
<style scoped>
.book-case {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 1.1em 0.5em;
  container-type: inline-size;
}
/* Recessed sight frame. Leave the tabs outside the illustration. */
.book-case::before {
  content: '';
  position: absolute;
  inset: 9px 4px;
  background: #58dce47a;
  clip-path: polygon(
    0 10px,
    10px 0,
    100% 0,
    100% calc(100% - 10px),
    calc(100% - 10px) 100%,
    0 100%,
    0 10px,
    1px 10.5px,
    1px calc(100% - 1px),
    calc(100% - 10.5px) calc(100% - 1px),
    calc(100% - 1px) calc(100% - 10.5px),
    calc(100% - 1px) 1px,
    10.5px 1px,
    1px 10.5px
  );
}
.book-case::after {
  content: '';
  position: absolute;
  inset: 4px 20%;
  background:
    linear-gradient(135deg, #4cdfea88 50%, transparent 51%) top left / 11px 11px no-repeat,
    linear-gradient(-45deg, #4cdfea88 50%, transparent 51%) bottom right / 11px 11px no-repeat;
  pointer-events: none;
}
.book-case h2 {
  display: flex;
  align-items: center;
  margin: 0;
  flex-wrap: wrap;
  justify-content: center;
  gap: 3px 8px;
  color: var(--seer-light);
  font: clamp(16px, 10cqw, 26px)/1.2 var(--seer-title);
  text-shadow: 0 2px #003953;
}
.book-case .book-number {
  font: 0.95em var(--seer-number);
  letter-spacing: 0.05em;
}
.book-case h2 span {
  display: flex;
  align-items: center;
  gap: 3px;
}
.book-tally {
  display: flex;
  justify-content: space-evenly;
  gap: 4px;
  width: 100%;
  text-align: center;
  color: #a7e2ed;
  font-size: clamp(12px, 6.6cqw, 16px);
  line-height: 1.25;
}
.book-tally b {
  color: #ffed77;
}
.book-stage {
  width: 100%;
  height: min(100cqw, 270px);
  min-height: 110px;
  margin: 0.35em 0;

  position: relative;
  container-type: size;
  isolation: isolate;
  color: #4beafda8;
}
.book-stage .seer-radar {
  position: absolute;
  width: min(98cqw, 88cqh);
  left: 50%;
  top: 46%;
  transform: translate(-50%, -50%);
  opacity: 0.72;
}
.book-stage.seer-pedestal::after {
  inset: 80% 9% 5%;
  border-width: 1px;
}
.book-stage .partner-art {
  position: absolute;
  inset: 12% 7% 12%;
  z-index: 2;
}

@container (width < 380px) {
  .book-tally b {
    display: block;
  }
  .book-case {
    padding-inline: 5px;
  }
}
</style>

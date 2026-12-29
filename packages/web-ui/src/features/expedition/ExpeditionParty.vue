<script setup lang="ts">
import { openingMember, type Run } from '@arcadia-eternity/expedition'
import { Flag, WarningFilled } from '@element-plus/icons-vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '@/components/PetIcon.vue'
import GenderIcon from '@/components/GenderIcon.vue'
import { memberHpLabel } from './memberHp'

defineProps<{ run: Run; selected?: string; disabled?: boolean; eligible?: string[]; compact?: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()
const data = useGameDataStore()
</script>

<template>
  <div class="party-strip seer-scroll" :class="{ compact }" role="group" aria-label="当前队伍">
    <button
      v-for="m in run.team"
      :key="m.id"
      :class="{ 'seer-avatar': compact, lead: compact && m.id === openingMember(run)?.id }"
      :aria-pressed="selected === m.id"
      :disabled="disabled || (eligible && !eligible.includes(m.id))"
      type="button"
      @click="emit('select', m.id)"
    >
      <PetIcon
        class="party-avatar"
        aria-hidden="true"
        :species="data.getSpecies(m.species)"
        :id="data.getSpecies(m.species)?.num"
      />
      <span
        ><b>
          <Flag v-if="!compact && m.id === openingMember(run)?.id" aria-hidden="true" />
          <span v-if="m.id === openingMember(run)?.id" class="lead-tag">首发</span>{{ m.name }}
          <GenderIcon :gender="m.gender" />
        </b>
        <small>
          <ElementIcon
            v-if="data.getSpecies(m.species)"
            :element="data.getSpecies(m.species)!.element"
            :size="16"
            aria-hidden="true"
          />
          <span>LV.{{ m.level }}</span>
          <WarningFilled v-if="!m.hp" class="fainted" aria-hidden="true" />
          <span>{{ memberHpLabel(m, data) }}</span>
        </small>
        <meter min="0" max="1" :value="m.hp" aria-hidden="true"
      /></span>
    </button>
  </div>
</template>

<style scoped>
.party-strip {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.25rem 0;
}
.party-strip button {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.6rem;
  text-align: left;
}
.party-strip meter {
  display: block;
  width: 100%;
  height: 0.5rem;
}
.party-strip b,
.party-strip small {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.party-strip small {
  color: #cbfc8d;
  font-variant-numeric: tabular-nums;
}
.party-strip svg {
  width: 1em;
  height: 1em;
  color: #9cd4ff;
}
.party-strip .fainted {
  color: #ffb0a2;
}
.party-avatar {
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
}

.compact {
  container-type: inline-size;
  justify-content: safe center;
}
.compact button {
  flex: 1 0 5.15rem;
  min-width: 0;
  max-width: 13rem;
  flex-direction: column;
  justify-content: center;
  padding: 0.4rem 0.1rem;
  position: relative;
  background: var(--seer-sheen), #030e1d;
  color: var(--seer-light);
  border: 1px solid #297686;
  border-radius: 6px;
}
.compact .lead {
  border-color: #82f6ff;
  box-shadow: inset 0 0 10px #28cdec66;
}
.compact .lead-tag {
  position: absolute;
  top: 3px;
  right: -1px;
  transform: rotate(9deg);
  font: 14px var(--seer-title);
  color: #ffdf31;
  text-shadow:
    1px 1px 1px #370c00,
    -1px -1px 1px #370c00;
  background: #311305d9;
  padding: 1px 3px;
}
.compact .element-icon {
  position: absolute;
  top: 3px;
  left: 3px;
}
.compact .party-avatar {
  width: clamp(2rem, 12cqw, 4rem);
  height: clamp(2rem, 12cqw, 4rem);
}
.compact button > span:last-child {
  width: 94%;
}
.compact meter {
  appearance: none;
  border: 0;
  background: #102837;
  height: 5px;
  margin-top: 4px;
  border-radius: 3px;
  overflow: hidden;
}
.compact meter::-webkit-meter-bar {
  border: none;
  background: #102837;
}
.compact meter::-webkit-meter-optimum-value {
  background: linear-gradient(#b9ff57, #57bf00);
}
.compact meter::-moz-meter-bar {
  background: #83e619;
}
.party-strip.compact small,
.compact b {
  justify-content: center;
  flex-wrap: wrap;
  font-size: 0.8rem;
}

@container (width < 390px) {
  .party-strip.compact small {
    font-size: 0.72rem;
  }
  .compact .lead-tag {
    font-size: 11px;
  }
}
</style>

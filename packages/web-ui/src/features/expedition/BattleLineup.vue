<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { computed, ref } from 'vue'
import { lineupOrder, type EventOption, type Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { memberHpLabel } from './memberHp'
import PartyPosition from './PartyPosition.vue'

const props = defineProps<{
  run: Run
  lineup: NonNullable<EventOption['lineup']>
  backLabel: string
  busy?: boolean
}>()
const emit = defineEmits<{ confirm: [ids: string[]]; back: [] }>()
const data = useGameDataStore()
const order = ref(lineupOrder(props.run, props.lineup.fixedLead))
const members = computed(() => [
  ...order.value.map(id => props.run.team.find(m => m.id === id)!),
  ...props.run.team.filter(m => !m.hp),
])
const participants = computed(() => order.value.slice(0, props.lineup.limit))
function move(from: number, to: number) {
  const [id] = order.value.splice(from, 1)
  order.value.splice(to, 0, id)
}
</script>

<template>
  <section class="lineup" aria-label="本场出战顺序">
    <strong class="seer-section-title">排在前 {{ participants.length }} 位的精灵出战</strong>
    <ol aria-live="polite">
      <li
        v-for="(member, index) in members"
        :key="member.id"
        :class="{ active: index < participants.length, fainted: !member.hp }"
      >
        <div class="portrait seer-avatar-frame">
          <PetIcon class="size-full" :species="data.getSpecies(member.species)" aria-hidden="true" />
        </div>
        <div>
          <b>{{ member.name }}</b>
          <span>Lv.{{ member.level }} · {{ memberHpLabel(member, data) }}</span>
        </div>
        <em v-if="member.id === lineup.fixedLead">固定首发</em>
        <em v-else>{{
          !member.hp ? '已倒下' : index >= lineup.limit ? '不参战' : index < lineup.starters ? '首发' : '替补'
        }}</em>
        <PartyPosition
          v-if="member.hp && member.id !== lineup.fixedLead"
          :first="lineup.fixedLead ? 1 : 0"
          :aria-label="'调整' + member.name + '的出战顺序'"
          numbered
          :position="index"
          :size="order.length"
          @move="move(index, $event)"
        />
      </li>
    </ol>
    <div class="actions">
      <button class="seer-btn seer-btn--clear" type="button" :disabled="busy" @click="emit('back')">
        {{ backLabel }}
      </button>
      <SeerButton
        variant="reflect" tone="gold" class="go"
        :disabled="busy || participants.length < lineup.starters"
        @click="emit('confirm', participants)"
      >
        确认出战
      </SeerButton>
    </div>
  </section>
</template>

<style scoped>
.lineup {
  margin-top: 0.65em;
}
ol {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45em;
  margin-block: 0.6em;
  padding: 0;
  counter-reset: slot;
}
li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.5em;
  counter-increment: slot;
  border: 1px solid var(--seer-rule);
  background: #030b16;
  border-radius: 5px;
  padding: 0.4em 0.6em;
  color: #b8cad9;
}
li.active {
  color: white;
  border-color: #4cbeca;
  background: var(--seer-sheen), #071827;
}
.portrait {
  position: relative;
  width: 2.6em;
  height: 2.6em;
}
.portrait::after {
  content: counter(slot);
  position: absolute;
  bottom: 0;
  right: 0;
  background: #041021;
  padding: 0 3px;
  color: var(--seer-sub);
  font: 1em/1.12 var(--seer-number);
}
.active .portrait::after {
  color: var(--seer-gold);
}
li div span {
  display: block;
  font-size: 0.8em;
  color: #c7dfef;
}
li em {
  font-size: 0.85em;
  font-weight: 700;
  font-style: normal;
}
.active em {
  color: var(--battle-cyan);
}
.fainted {
  opacity: 0.7;
}
.lineup li select {
  padding-block: 0.35em;
  font-size: 0.9em;
}
.actions {
  display: flex;
  justify-content: space-between;
  gap: 0.5em;
}
@media (max-width: 740px) {
  ol {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 400px), (orientation: landscape) and (max-height: 520px) {
  li {
    gap: 0.35em;
    padding: 0.2em 0.4em;
    font-size: 0.9em;
  }
  .portrait {
    width: 2.2em;
    height: 2.2em;
  }
}
</style>

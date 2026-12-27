<script setup lang="ts">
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
    <strong>排在前 {{ participants.length }} 位的精灵出战</strong>
    <ol aria-live="polite">
      <li
        v-for="(member, index) in members"
        :key="member.id"
        :class="{ active: index < participants.length, fainted: !member.hp }"
      >
        <PetIcon class="portrait" :species="data.getSpecies(member.species)" aria-hidden="true" />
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
      <button type="button" :disabled="busy" @click="emit('back')">{{ backLabel }}</button>
      <button
        class="go"
        type="button"
        :disabled="busy || participants.length < lineup.starters"
        @click="emit('confirm', participants)"
      >
        确认出战
      </button>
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
}
li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.5em;
  border: 1px solid #50647b;
  background: #101e31;
  border-radius: 10px;
  padding: 0.4em 0.6em;
  color: #b8cad9;
}
li.active {
  color: white;
  border-color: #4cbeca;
  background: linear-gradient(110deg, #154762, #10273f);
}
.portrait {
  width: 2.6em;
  height: 2.6em;
}
li span {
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
  padding: 0.35em;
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

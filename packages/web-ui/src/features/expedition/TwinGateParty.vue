<script setup lang="ts">
import { computed, ref } from 'vue'
import type { EventOption, Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { memberHpLabel } from './memberHp'

const props = defineProps<{ run: Run; options: Pick<EventOption, 'key' | 'label' | 'pair'>[] }>()
const emit = defineEmits<{ choose: [key: string] }>()
const data = useGameDataStore()
const selected = ref<string[]>([])
const match = computed(() =>
  props.options.find(o => o.pair && o.pair[0] === selected.value[0] && o.pair[1] === selected.value[1]),
)
function toggle(id: string) {
  const index = selected.value.indexOf(id)
  if (index >= 0) selected.value.splice(index, 1)
  else if (selected.value.length < 2) selected.value.push(id)
}
</script>

<template>
  <div class="twin-party" role="group" aria-label="选择两只出战精灵">
    <button
      v-for="member in run.team"
      :key="member.id"
      :aria-pressed="selected.includes(member.id)"
      :disabled="!member.hp || (selected.length === 2 && !selected.includes(member.id))"
      @click="toggle(member.id)"
    >
      <PetIcon class="portrait" :species="data.getSpecies(member.species)" aria-hidden="true" />
      <span>
        {{ member.name }}
        <small>Lv.{{ member.level }} · {{ memberHpLabel(member, data) }}</small>
      </span>
      <b v-if="selected.includes(member.id)">{{ selected.indexOf(member.id) + 1 }}</b>
    </button>
  </div>
  <div class="gate-actions">
    <button v-for="o in options.filter(o => !o.pair)" :key="o.key" @click="emit('choose', o.key)">
      {{ o.label }}
    </button>
    <button class="go" :disabled="!match" @click="match && emit('choose', match.key)">
      双打出战 · {{ selected.length }}/2
    </button>
  </div>
</template>

<style scoped>
.twin-party {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13em), 1fr));
  gap: 0.5em;
  margin-block: 0.8em;
}
.twin-party button {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.55em;
  padding: 0.45em;
  text-align: left;
}
.portrait {
  width: 2.6em;
  height: 2.6em;
  flex: none;
}
.twin-party small {
  display: block;
  color: #c7dfef;
  font-size: 0.8em;
}
.twin-party b {
  position: absolute;
  inset: 0.25em 0.35em auto auto;
  border-radius: 50%;
  width: 1.4em;
  text-align: center;
  line-height: 1.4em;
  background: var(--battle-cyan);
  color: #07192e;
}
.gate-actions {
  display: flex;
  flex-wrap: wrap-reverse;
  justify-content: space-between;
  gap: 0.5em;
}
@media (max-width: 600px) and (orientation: portrait) {
  .twin-party {
    grid-template-columns: 1fr 1fr;
  }
  .twin-party button {
    flex-direction: column;
    font-size: 0.9em;
    gap: 0.15em;
    text-align: center;
  }
  .gate-actions button {
    flex: 1 1 auto;
  }
}
@media (orientation: landscape) and (max-height: 520px) {
  .twin-party {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.35em;
    margin-block: 0.4em;
  }
  .twin-party button {
    font-size: 0.9em;
    padding: 0.25em;
  }
  .portrait {
    width: 2.2em;
    height: 2.2em;
  }
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Right } from '@element-plus/icons-vue'
import { trainingLimits } from '@arcadia-eternity/const'
import type { EventOption, Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { statList } from '@/utils/teamBuildComparison'
import { stats } from './labels'

const props = defineProps<{
  run: Run
  choices: (NonNullable<EventOption['effort']> & { key: string })[]
  detail?: string
  busy?: boolean
}>()
const emit = defineEmits<{ confirm: [key: string] }>()
const data = useGameDataStore()
const recipient = ref(props.choices[0].member)
const selected = ref<string>()
const member = computed(() => props.run.team.find(m => m.id === recipient.value)!)
const total = computed(() => Object.values(member.value.evs).reduce((sum, n) => sum + n, 0))
const options = computed(() =>
  props.choices
    .filter(c => c.member === recipient.value)
    .map(({ key, gains }) => {
      const changes = statList.flatMap(stat => {
        const gain = gains[stat]
        if (gain === undefined) return []
        const before = member.value.evs[stat]
        return [{ stat, before, gain, after: before + gain }]
      })
      return { key, changes, gain: changes.reduce((sum, row) => sum + row.gain, 0) }
    }),
)
const choice = computed(() =>
  options.value.length === 1 ? options.value[0] : options.value.find(c => c.key === selected.value),
)
function select(id: string) {
  if (recipient.value === id) return
  recipient.value = id
  selected.value = undefined
}
</script>

<template>
  <section class="effort" aria-label="分配学习力">
    <div class="members" role="group" aria-label="选择队员">
      <button
        class="seer-glass exp-action"
        v-for="(m, index) in run.team"
        :key="m.id"
        type="button"
        :aria-label="index + 1 + ' · ' + m.name + ' Lv.' + m.level"
        :aria-pressed="recipient === m.id"
        :disabled="busy || !choices.some(c => c.member === m.id)"
        @click="select(m.id)"
      >
        <PetIcon class="portrait" :species="data.getSpecies(m.species)" aria-hidden="true" />
        <span>{{ index + 1 }} · {{ m.name }}</span>
      </button>
    </div>
    <div class="summary" aria-live="polite">
      <b>{{ member.name }} Lv.{{ member.level }}</b>
      <span
        >总学习力 {{ total
        }}<strong v-if="choice"
          ><Right aria-hidden="true" /><span class="sr-only">增加至</span>{{ total + choice.gain }}</strong
        >
        / {{ trainingLimits.effortTotal }}</span
      >
    </div>
    <div class="attributes" role="group" aria-label="选择属性">
      <button
        class="seer-glass exp-action"
        v-for="option in options"
        :key="option.key"
        type="button"
        :disabled="busy"
        :aria-pressed="option.key === choice?.key"
        @click="selected = option.key"
      >
        <span v-for="row in option.changes" :key="row.stat" class="change">
          <b
            >{{ stats[row.stat] }} <strong>+{{ row.gain }}</strong></b
          >
          <span class="values"
            >{{ row.before }} <Right aria-hidden="true" /><span class="sr-only">变为</span>{{ row.after }} /
            {{ trainingLimits.effort }}</span
          >
        </span>
      </button>
    </div>
    <div v-if="detail" class="detail">{{ detail }}</div>
    <div class="actions">
      <slot />
      <button class="confirm seer-glass exp-action" type="button" :disabled="busy || !choice" @click="choice && emit('confirm', choice.key)">
        确认分配<template v-if="choice"> · {{ member.name }} +{{ choice.gain }}</template>
      </button>
    </div>
  </section>
</template>

<style scoped>
.effort {
  display: grid;
  gap: 0.6em;
  margin-top: 0.8em;
}
.members,
.attributes,
.actions,
.summary {
  display: flex;
  align-items: stretch;
  gap: 0.45em;
}
.summary {
  flex-wrap: wrap;
  justify-content: space-between;
  font-size: 0.95em;
}
.effort .members button {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  align-items: center;
  gap: 0.2em;
  min-width: 0;
  padding: 0.4em 0.2em;
  font-size: 0.9em;
}
.members span {
  max-width: 100%;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.portrait {
  width: 2.8em;
  height: 2.8em;
}
.attributes button {
  flex: 1 1 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-evenly;
  gap: 0.4em;
}
.attributes .change {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  column-gap: 0.65em;
}
.values {
  white-space: nowrap;
  font-size: 0.9em;
}
.effort svg {
  display: inline-block;
  width: 1em;
  height: 1em;
  margin-inline: 0.25em;
  vertical-align: -0.16em;
}
.detail {
  color: #b8d4eb;
  font-size: 0.88em;
}
.actions {
  flex-wrap: wrap;
}
.effort .actions .confirm {
  flex: 1 0 auto;
  background: linear-gradient(#ffeb83, #ffa530);
  border-color: #ffefb5;
  color: #38200c;
}
@media (max-width: 600px) {
  .members:has(button:nth-child(4)) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .effort .attributes button {
    padding: 0.35em;
  }
  .attributes b {
    flex-basis: 100%;
  }
}
@media (orientation: landscape) and (max-height: 520px) {
  .effort {
    gap: 0.35em;
    margin-top: 0.4em;
  }
  .effort .members button {
    flex-direction: row;
    justify-content: center;
    align-content: center;
  }
  .portrait {
    width: 2.2em;
    height: 2.2em;
    flex: none;
  }
}
@media (600px < width <= 760px) {
  .members:has(button:nth-child(5)) button {
    flex-direction: column;
  }
}
</style>

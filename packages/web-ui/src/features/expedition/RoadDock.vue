<script setup lang="ts">
import { computed, ref } from 'vue'
import { roadWindow, standardLength, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { ArrowRightBold, Guide, Flag, WarningFilled } from '@element-plus/icons-vue'
import { skillName, emblemName, stats } from './labels'
import ArchiveButton from './ArchiveButton.vue'
import JourneyTeam from './JourneyTeam.vue'
const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const data = useGameDataStore()
const world = props.content.world!
const run = computed(() => props.current.run)
const road = computed(() => roadWindow(props.content, props.current))
const forecast = computed(() => road.value.forecast)
const event = computed(() => road.value.event)
const managing = ref(false)
const kinds = { wild: '野生', trainer: '训练师', leader: '首领', champion: '守关', final: '终局' }
function act(action: Parameters<typeof road.value.actions.execute>[0]) {
  const { actions } = road.value
  if (actions.canExecute(action)) {
    actions.execute(action)
    emit('change', actions.checkpoint.state)
  }
}
</script>
<template>
  <div class="exp-dock itinerary" :class="{ managing }">
    <header>
      <h2>
        第 {{ run.wins + 1 }} 战 <small>/ {{ standardLength }}</small>
      </h2>
      <strong>{{ forecast.title ?? road.offers[0].region }}</strong>
      <ArchiveButton :content="content" :profile="current.profile" compact />
      <button @click="managing = !managing">{{ managing ? '返回行程' : '整备队伍' }}</button>
    </header>
    <JourneyTeam v-if="managing" :content="content" :current="current" :road="road" @act="act" />
    <div v-else class="itinerary-body">
      <div v-if="forecast.warning || forecast.hint" class="warning">
        <p><WarningFilled />{{ forecast.warning ?? forecast.hint }}</p>
        <details v-if="forecast.mechanics?.length">
          <summary>终章机制</summary>
          <ul>
            <li v-for="text in forecast.mechanics" :key="text">{{ text }}</li>
          </ul>
        </details>
      </div>
      <ol v-if="forecast.finale" class="finale" aria-label="终章行程">
        <li
          v-for="(stop, i) in forecast.finale"
          :key="stop.id"
          :aria-current="standardLength - forecast.finale.length + i === run.wins ? 'step' : undefined"
          :class="{ passed: standardLength - forecast.finale.length + i < run.wins }"
        >
          <PetIcon
            aria-hidden="true"
            :species="data.getSpecies(stop.roster[0])"
            :id="data.getSpecies(stop.roster[0])?.num"
          />
          <span
            >{{ standardLength - forecast.finale.length + i + 1 }} · {{ stop.location }}
            <small>{{ stop.roster.map(world.name).join('、') }} Lv.{{ stop.level }}</small></span
          >
        </li>
      </ol>
      <section v-if="event" class="event">
        <h3><Guide />{{ event.title }}</h3>
        <p>{{ event.text }}</p>
        <div class="exp-options">
          <button
            v-for="option in event.options"
            :key="option.key"
            :disabled="!road.actions.canExecute(road.choose(option.key))"
            @click="act(road.choose(option.key))"
          >
            {{ option.label }}<small v-if="option.skill">{{ skillName(option.skill) }}</small
            ><small v-if="option.emblem">{{ emblemName(option.emblem) }}</small
            ><small v-if="option.detail">{{ option.detail }}</small>
          </button>
        </div>
      </section>
      <div class="exp-options paths">
        <button v-for="o in road.offers" :key="o.key" class="path-choice" @click="act(road.proceed(o.key))">
          <PetIcon
            aria-hidden="true"
            :id="data.getSpecies(o.stop.roster[0])?.num"
            :species="data.getSpecies(o.stop.roster[0])"
          />
          <span
            ><em>{{ o.region }} · {{ o.stop.location }}</em>
            <b
              >{{ o.stop.invitation ? '邀战' : kinds[o.stop.kind] }}　{{
                o.stop.roster.map(world.name).join('、')
              }}　Lv.{{ o.stop.level }}</b
            >
            <small v-if="road.offers.length > 1 && o.preview && road.offers.every(option => !option.stop.invitation)"
              >首领 · {{ world.name(o.preview.roster[0]) }}</small
            >
            <small v-if="o.scan"
              ><span v-for="row in o.scan" :key="row.stat"
                >{{ stats[row.stat] }}{{ row.value }}{{ row.improves ? '↑ ' : ' ' }}</span
              ></small
            >
            <small v-if="o.clue"
              >第 {{ o.clue.battle }} 战 · {{ o.clue.location }}有{{ world.name(o.clue.species) }}的踪迹</small
            >
            <small v-else-if="o.stop.invitation">战胜后招募</small>
          </span>
          <strong
            ><Flag v-if="o.stop.kind === 'final'" />{{ o.stop.invitation ? '应战' : '迎战' }}<ArrowRightBold
          /></strong>
        </button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.itinerary {
  grid-template-rows: auto minmax(0, 1fr);
  overflow: hidden;
}
.itinerary-body {
  display: grid;
  gap: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 3px;
}
.itinerary.managing {
  height: 100%;
  background: linear-gradient(#102746ed, #061427fb);
}
.itinerary .path-choice {
  border-color: #72abca;
  padding: 14px 20px;
}
.path-choice em {
  font-style: normal;
  color: #c2d9ed;
  font-size: 0.9em;
}
.path-choice strong,
.warning p,
.event h3,
.finale li {
  display: flex;
  align-items: center;
  gap: 6px;
}
.path-choice b {
  margin: 3px 0;
}
svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}
.warning,
.event {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.warning {
  font-size: 0.93em;
}
.warning p {
  color: #ffe997;
  flex: 1 1 65%;
}
.warning details[open] {
  flex: 1 0 100%;
}
.warning summary {
  width: fit-content;
  cursor: pointer;
  color: var(--battle-cyan);
  padding: 6px;
}
.warning ul {
  list-style: disc;
  padding-left: 1.4em;
}
.event {
  border-block: 1px solid #447394;
  padding-block: 12px;
}
.event h3 {
  color: var(--battle-gold);
  font-weight: 800;
}
.event .exp-options {
  margin-left: auto;
}
.finale {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  font-size: 0.85em;
}
.finale li {
  padding: 5px;
}
.finale li[aria-current] {
  background: #134c64;
  border-radius: 8px;
  color: var(--battle-gold);
}
.finale .pet-icon {
  width: 3em;
  height: 3em;
  flex: none;
}
.passed {
  opacity: 0.6;
}
@container (width<780px) {
  .finale {
    grid-template-columns: 1fr 1fr;
  }
  .finale li {
    padding: 3px;
  }
  .finale .pet-icon {
    width: 2.35em;
    height: 2.35em;
  }
  .itinerary .path-choice .pet-icon {
    width: 52px;
    height: 52px;
  }
  .event .exp-options {
    margin: 0;
    flex: 1 1 100%;
    gap: 6px;
  }
  .event button {
    flex: 1;
  }
}
@container (width < 480px) {
  .itinerary header {
    gap: 6px;
  }
  .itinerary header strong {
    display: none;
  }
}
</style>

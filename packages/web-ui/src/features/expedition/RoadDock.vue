<script setup lang="ts">
import ExpeditionImage from './ExpeditionImage.vue'
import { computed, inject, ref, shallowRef, watch } from 'vue'
import { roadWindow, standardLength, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { ArrowRightBold, Guide, Flag, WarningFilled, Compass, Tickets } from '@element-plus/icons-vue'
import { skillName, emblemName, stats } from './labels'
import RoadVignette from './RoadVignette.vue'
import { eventScene, eventDialogue, storyCue, objectiveText, journeyBackdrop } from './roadScene'
import ArchiveButton from './ArchiveButton.vue'
import { forcedExpeditionEvent } from './expeditionConsole'
import JourneyTeam from './JourneyTeam.vue'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ content: ExpeditionContent; current: Journey; preview?: boolean }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const data = useGameDataStore()
const world = props.content.world!
const run = computed(() => props.current.run)
const forcedEvent = inject(forcedExpeditionEvent, undefined)
const road = computed(() => roadWindow(props.content, props.current, forcedEvent?.value))
const forecast = computed(() => road.value.forecast)
const event = computed(() => road.value.event)
const contract = computed(() => road.value.contract)
const cue = computed(() => storyCue(run.value.story, run.value.wins))
const omen = computed(() => {
  const frame = cue.value
  const story = forecast.value
  if (!frame || !story.hint) return
  const index = story.finale ? run.value.wins + story.finale.length - standardLength : -1
  const stop = story.finale?.[index]
  return {
    scene: { ...frame.scene, species: stop?.roster[0] },
    title: stop?.location ?? story.title ?? '沿途异象',
    text: frame.line,
  }
})
const managing = ref(false)
const chipOwner = ref('')
const eventHidden = ref(false)
const showEvent = computed(() => !props.preview && !!event.value && !eventHidden.value)
watch([() => event.value?.id, () => run.value.wins, () => forcedEvent?.value], () => {
  chipOwner.value = ''
  eventHidden.value = false
})
const chipMenus = computed(() =>
  run.value.team.flatMap((member, index) => {
    const count = event.value?.options.filter(o => o.chip?.member === member.id).length
    return count ? [{ member, index, count }] : []
  }),
)
const visibleOptions = computed(() =>
  event.value?.options.filter(o => (chipOwner.value ? o.chip?.member === chipOwner.value : !o.chip)),
)
const kinds = { wild: '野生', trainer: '训练师', leader: '首领', champion: '守关', final: '终局' }
const pending = shallowRef<Journey>()
watch(
  () => props.current.run,
  () => {
    pending.value = undefined
  },
)
const pendingStage = computed(() => {
  const run = pending.value?.run
  return run?.contract?.stages.find(stage => stage.at === run.wins)
})
const encounter = computed(() => {
  const phase = pending.value?.run.phase
  return phase?.kind === 'battle' ? phase.encounter : undefined
})
function returnToRoad() {
  pending.value = undefined
  eventHidden.value = true
}
function startBattle() {
  if (!pending.value) return
  const next = pending.value
  pending.value = undefined
  emit('change', next)
}
function act(action: Parameters<typeof road.value.actions.execute>[0]) {
  const { actions } = road.value
  if (actions.canExecute(action)) {
    actions.execute(action)
    emit('change', actions.checkpoint.state)
  }
}
function proceed(key: string) {
  if (!contract.value?.arrived || contract.value.stage.optional) {
    act(road.value.proceed(key))
    return
  }
  const preview = roadWindow(props.content, props.current, forcedEvent?.value)
  const choice = preview.proceed(key)
  if (!preview.actions.canExecute(choice)) return
  preview.actions.execute(choice)
  pending.value = preview.actions.checkpoint.state
}
function chooseEvent(key: string) {
  const preview = roadWindow(props.content, props.current, forcedEvent?.value)
  const choice = preview.choose(key)
  if (!preview.actions.canExecute(choice)) return
  preview.actions.execute(choice)
  const next = preview.actions.checkpoint.state
  if (next.run.phase.kind === 'battle') pending.value = next
  else emit('change', next)
}
</script>
<template>
  <RoadVignette
    v-if="encounter"
    class="event"
    conversation
    :scene="
      eventScene(
        pending?.run.contract?.id ?? event?.id ?? '',
        encounter.enemies[0]?.species,
        encounter.location,
        encounter.region,
      )
    "
    :title="encounter.location ?? encounter.id"
    :speaker-name="encounter.enemies[0]?.name"
    :text="pendingStage?.detail ?? event?.text ?? encounter.location ?? encounter.id"
    data-testid="expedition-battle-dialogue"
  >
    <template #conditions>
      <strong v-if="pendingStage?.objective" class="condition">{{ objectiveText(run, pendingStage.objective) }}</strong>
    </template>
    <div class="exp-options">
      <button type="button" @click="startBattle">开战</button>
      <button type="button" @click="returnToRoad">返回行程</button>
    </div>
  </RoadVignette>
  <RoadVignette
    v-else-if="showEvent && event"
    class="event"
    conversation
    :key="event.id"
    :scene="
      eventScene(event.id, event.speaker, contract?.arrived ? contract.stage.location : undefined, run.path?.at(-1))
    "
    :title="event.title"
    :text="event.text"
    :lines="eventDialogue(event.id, contract?.id === event.id && contract.arrived)"
    :speaker-name="event.speaker ? world.name(event.speaker) : undefined"
    data-testid="expedition-event-dialogue"
  >
    <template #conditions>
      <strong v-if="contract?.id === event.id && contract.arrived && contract.stage.objective" class="condition">
        {{ objectiveText(run, contract.stage.objective) }}
      </strong>
    </template>
    <div :key="chipOwner" class="exp-options">
      <button v-if="chipOwner" class="chip-back" @click="chipOwner = ''">返回营地选项</button>
      <template v-else>
        <button v-for="menu in chipMenus" :key="menu.member.id" @click="chipOwner = menu.member.id">
          {{ menu.index + 1 }} · {{ menu.member.name }} Lv.{{ menu.member.level }}
          <small>选择芯片 · {{ menu.count }}</small>
        </button>
        <button type="button" @click="eventHidden = true">查看行程</button>
      </template>
      <button
        v-for="option in visibleOptions"
        :key="option.key"
        :disabled="!road.actions.canExecute(road.choose(option.key))"
        @click="chooseEvent(option.key)"
      >
        <PetIcon
          v-if="option.chip"
          aria-hidden="true"
          class="chip-icon"
          :species="data.getSpecies(option.chip.species)"
          :id="data.getSpecies(option.chip.species)?.num"
        />
        {{ option.label }}<small v-if="option.skill">{{ skillName(option.skill) }}</small
        ><small v-if="option.emblem">{{ emblemName(option.emblem) }}</small
        ><small v-if="option.detail && option.detail !== event.text">{{ option.detail }}</small>
      </button>
    </div>
  </RoadVignette>
  <div v-else class="exp-dock itinerary" :class="{ managing }">
    <header>
      <h2>
        <Compass /> 第 {{ run.wins + 1 }} 战 <small>/ {{ standardLength }}</small>
      </h2>
      <strong>{{ forecast.title ?? road.offers[0].region }}</strong>
      <ArchiveButton :content="content" :profile="current.profile" compact />
      <button @click="managing = !managing"><Tickets />{{ managing ? '返回行程' : '整备队伍' }}</button>
    </header>
    <JourneyTeam v-if="managing" :content="content" :current="current" :road="road" @act="act" />
    <div v-else class="itinerary-body">
      <RoadVignette v-if="omen" v-bind="omen" :key="run.wins" data-testid="expedition-omen" />
      <div v-if="forecast.warning || (!omen && forecast.hint)" class="warning">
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
      <section v-if="road.passengers !== undefined || road.reunionPhoto" class="brothers" role="status">
        <ExpeditionImage
          v-for="n in 5"
          :key="n"
          asset="seahorse"
          alt=""
          :class="{ absent: n > (road.passengers ?? 5) }"
        />
        <span v-if="road.reunionPhoto">向导寄来的团聚合照</span>
        <span v-else>
          海马五兄弟 · {{ road.passengers }} / 5<span v-if="road.passengers === 5"> · 狂暴漩涡团聚</span>
        </span>
      </section>
      <section v-if="contract" class="contract" aria-label="委托进度">
        <h3><Guide />第 {{ contract.stage.at + 1 }} 战 · {{ contract.stage.location }}</h3>
        <span>{{ contract.stage.roster.map(world.name).join('、') }}</span>
        <span v-if="contract.stage.recruit">招募 · {{ world.name(contract.stage.recruit) }}</span>
        <button v-if="!preview && contract.stage.optional && !contract.arrived" @click="act(road.cancelContract())">
          取消追踪
        </button>
      </section>
      <button v-if="event && !preview" type="button" @click="eventHidden = false">{{ event.title }}</button>
      <div class="exp-options paths">
        <component
          :is="preview ? 'article' : 'button'"
          v-for="o in road.offers"
          :key="o.key"
          class="path-choice"
          @click="!preview && proceed(o.key)"
        >
          <ExpeditionImage class="path-scene" :asset="journeyBackdrop(o.stop.region, o.stop.location)" alt="" />
          <PartnerArt :species="o.stop.roster[0]" class="path-opponent" />
          <span class="path-details"
            ><em>{{ o.region }} · {{ o.stop.location }}</em>
            <b
              >{{ o.stop.invitation ? '邀战' : o.stop.kind === 'trainer' ? o.stop.id : kinds[o.stop.kind] }}　{{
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
            <small v-if="o.scout">{{ o.scout }}</small>
            <small v-if="o.stop.region === 'water' && road.passengers === 1">护送目的地 · 狂暴漩涡</small>
            <small v-if="o.scouted?.length"
              >探路 ·
              {{
                o.scouted.map(p => '第 ' + p.battle + ' 战 ' + p.location + ' ' + world.name(p.species)).join('　')
              }}</small
            >
            <small v-if="o.clue"
              >第 {{ o.clue.battle }} 战 · {{ o.clue.location }}有{{ world.name(o.clue.species) }}的踪迹</small
            >
            <small v-else-if="o.stop.invitation">战胜后招募</small>
          </span>
          <strong v-if="!preview"
            ><Flag v-if="o.stop.kind === 'final'" />{{
              contract?.arrived && contract.stage.optional ? '谢绝并前进' : o.stop.invitation ? '应战' : '迎战'
            }}<ArrowRightBold
          /></strong>
        </component>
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
  align-content: start;
  grid-template-columns: minmax(0, 1fr);
  overscroll-behavior: contain;
  padding: 3px;
}
.itinerary.managing {
  height: 100%;
  background: linear-gradient(#102746ed, #061427fb);
}
.brothers {
  display: flex;
  align-items: center;
  gap: 0.2em;
  color: var(--battle-cyan);
}
.brothers img {
  height: min(2.1em, 8cqw);
  width: min(2.1em, 8cqw);
  object-fit: cover;
  border-radius: 50%;
  background: #44749396;
  border: 1px solid;
}
.brothers img:last-of-type {
  margin-right: 0.45em;
}
.brothers .absent {
  filter: brightness(0.2);
  opacity: 0.48;
}
.itinerary header :is(h2, button) {
  display: flex;
  align-items: center;
  gap: 0.35em;
}
.itinerary header h2 svg {
  color: var(--battle-cyan);
}
.itinerary .path-choice {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: end;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  flex: 1 1 280px;
  min-width: 0;
  min-height: clamp(160px, 24cqh, 270px);
  overflow: hidden;
  overflow-wrap: anywhere;
  border: 1px solid #c9e8f680;
  border-radius: 12px;
  padding: 14px;
  background: #17334d;
  color: #fff;
  text-shadow: 0 1px 4px #030d18;
}
.itinerary .paths .path-scene {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -3;
}
.path-choice::before {
  position: absolute;
  content: '';
  inset: 0;
  background: linear-gradient(0deg, #061322f5 0%, #06132299 44%, transparent 82%);
  z-index: -1;
}
.path-opponent {
  position: absolute;
  right: 2%;
  top: 2%;
  width: 48%;
  height: 76%;
  z-index: -2;
}
.path-details {
  min-width: 0;
}
.path-choice em {
  font-style: normal;
  color: #c2d9ed;
  font-size: 0.9em;
}
.path-choice strong,
.warning p,
.contract h3,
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
.contract {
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
.contract {
  background: #041b2d;
  padding: 0.7em 1em;
  border-left: 0.25em solid var(--battle-gold);
}
.contract h3,
.condition {
  color: var(--battle-gold);
  font-weight: 800;
}
.event .exp-options {
  margin-top: 0.65em;
  gap: 8px;
}
.event button {
  flex: 1 0 auto;
  max-width: 100%;
  white-space: normal;
  padding: 0.5em 0.9em;
  text-align: left;
}
.event .chip-icon {
  float: left;
  height: 3em;
  width: 3em;
  margin-right: 0.5em;
}
.event button.chip-back {
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: center;
  flex-basis: 100%;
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
    flex: 1 1 auto;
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

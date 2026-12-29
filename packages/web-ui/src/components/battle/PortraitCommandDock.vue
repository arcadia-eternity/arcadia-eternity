<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { type SkillMessage } from '@arcadia-eternity/const'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useBattleStore } from '@/stores/battle'
import { useBattleViewStore } from '@/stores/battleView'
import { useCommandDock, skillName, skillType, climax, type CommandProps, type CommandEvents } from './commandDock'
import BattleGlyph from './BattleGlyph.vue'
import GameSettings from './GameSettings.vue'
import BattleSkinToggle from './BattleSkinToggle.vue'
import BattleLogPanel from './BattleLogPanel.vue'
import ElementIcon from './ElementIcon.vue'
import PortraitPet from './PortraitPet.vue'
import PortraitPager from './PortraitPager.vue'
import PortraitDetails from './PortraitDetails.vue'
import PetEdgeGlow from './PetEdgeGlow.vue'
import RageWater from './RageWater.vue'

const props = defineProps<CommandProps>()
const emit = defineEmits<CommandEvents>()
const settings = useGameSettingStore()
const store = useBattleStore()
const view = useBattleViewStore()
const rage = computed(() => props.switchPreview?.rage ?? store.currentPlayer?.rage ?? 0)
const maxRage = computed(() => store.currentPlayer?.maxRage ?? 100)
const teams = computed(() => [
  {
    id: 'pets',
    side: '我方',
    members: props.pets,
    active: props.allyActive,
    alive: props.allyAlive,
    foe: props.opponents?.find(p => props.enemyActive?.includes(p.id)),
  },
  {
    id: 'opponents',
    side: '对方',
    members: props.opponents ?? [],
    active: props.enemyActive,
    alive: props.enemyAlive,
    foe: props.pets.find(p => props.allyActive?.includes(p.id)),
  },
])
const pages = computed(() => {
  const extra = props.tabs ?? []
  return [
    ...extra.filter(t => t.icon !== 'capsule'),
    { id: 'pets', label: '我方', team: teams.value[0] },
    { id: 'skills', label: '战斗', icon: 'fight' as const },
    ...(props.opponents ? [{ id: 'opponents', label: '对方', team: teams.value[1] }] : []),
    ...extra.filter(t => t.icon === 'capsule'),
  ]
})
const middle = computed(() => pages.value.findIndex(t => t.id === 'skills'))
const { disabled, locked, canSwitch } = useCommandDock(props)
const index = computed(() => pages.value.findIndex(t => t.id === props.panel))
const detail = ref<{ start: number; side?: number }>()
const inspected = computed(() => (detail.value?.side === undefined ? undefined : teams.value[detail.value.side]))
const actor = computed(
  () =>
    props.switchPreview?.name ?? props.actingPet?.name ?? props.pets.find(p => props.allyActive?.includes(p.id))?.name,
)
const notice = computed(() => {
  if (props.waiting) return '已提交 · 等待对手'
  if (props.switchPreview && props.panel === 'skills')
    return (
      props.switchPreview.name +
      ' · ' +
      (props.switchPreview.rage === undefined ? '怒气待结算' : '预计 ' + props.switchPreview.rage + ' 怒气')
    )
  if (props.actingPet) return (props.replacing ? '补位' : '行动') + ' · ' + props.actingPet.name
  return ''
})
function select(i: number) {
  const id = pages.value[i].id
  if (!disabled(id)) emit('panel', id)
}
function close() {
  emit('panel')
}
watch(
  () => [props.waiting, props.panel, props.replacing],
  () => {
    detail.value = undefined
  },
)
function value(s: SkillMessage, field: 'power' | 'rage') {
  return props.modifier(s, field)?.currentValue ?? s[field]
}
function chargeLabel(s: SkillMessage) {
  if (rage.value < value(s, 'rage')) return '怒气不足'
  return locked(s) ? '暂不可用' : '可以释放'
}
</script>
<template>
  <section class="portrait-dock" data-testid="battle-command-dock" :inert="!!detail">
    <div class="latest" @click.self="view.openLogDetail()">
      <BattleLogPanel compact /><span v-if="notice" role="status">{{ notice }}</span
      ><BattleGlyph name="log" />
    </div>
    <nav class="battle-tabs" aria-label="切换面板">
      <template v-for="wing in [0, 1]" :key="wing">
        <button
          v-if="wing"
          class="fight-tab"
          :aria-pressed="panel === 'skills'"
          :disabled="disabled('skills')"
          @click="select(middle)"
        >
          <BattleGlyph name="fight" />战斗
        </button>
        <div class="wing">
          <template v-for="(tab, i) in pages" :key="tab.id">
            <button
              v-if="wing ? i > middle : i < middle"
              :aria-pressed="panel === tab.id"
              :disabled="disabled(tab.id)"
              :aria-label="tab.id === 'pets' ? '换宠' : tab.id === 'opponents' ? '对方精灵' : tab.label"
              @click="select(i)"
            >
              <BattleGlyph v-if="'icon' in tab" :name="tab.icon" />{{ tab.label }}
              <small v-if="'team' in tab"
                >{{ tab.team.alive ?? tab.team.members.filter(p => p.currentHp > 0).length }}/{{
                  tab.team.members.length
                }}</small
              >
            </button>
          </template>
        </div>
      </template>
    </nav>
    <PortraitPager :index="index" :count="pages.length" class="commands" @select="select">
      <div v-for="(tab, i) in pages" :key="tab.id" class="command-page" :inert="index !== i" :aria-hidden="index !== i">
        <div v-if="tab.id === 'skills'" class="skills">
          <div
            v-for="(s, j) in skills"
            :key="s.id"
            class="card"
            :class="{
              ultimate: climax(s),
              ready: climax(s) && !locked(s),
              weak: effectiveness(s) < 1,
              strong: effectiveness(s) > 1,
            }"
          >
            <RageWater
              v-if="climax(s)"
              :charge="rage / maxRage"
              :active="i === index && !detail && !view.showLogDetail && !store.isBattleEnd"
            />
            <button
              class="cast"
              data-testid="skill-button"
              :data-skill-id="s.id"
              :data-skill-base-id="s.baseId"
              :disabled="locked(s)"
              :aria-label="
                skillName(s) +
                ' · ' +
                skillType(s) +
                ' · 威力 ' +
                s.power +
                ' · 怒气 ' +
                s.rage +
                ' · 命中 ' +
                s.accuracy
              "
              @click="emit('skill', s.id)"
            >
              <span class="element"
                ><span class="orb"><ElementIcon :element="s.element" :size="climax(s) ? 28 : 30" /></span
                >{{ climax(s) ? '必杀' : skillType(s) }}</span
              >
              <span class="skill-data">
                <strong>{{ skillName(s) }}</strong>
                <span
                  >威力 <b>{{ value(s, 'power') }}</b></span
                ><span
                  >怒气 <b>{{ value(s, 'rage') }}</b></span
                >
              </span>
              <span v-if="climax(s)" class="charge"
                >{{ chargeLabel(s) }}<small>{{ rage }} / {{ maxRage }}</small></span
              >
            </button>
            <button class="info" :aria-label="skillName(s) + '详情'" @click="detail = { start: j }"><i>i</i></button>
          </div>
        </div>
        <div v-else-if="'team' in tab" class="pets">
          <div v-for="(pet, j) in tab.team.members" :key="pet.id" class="card">
            <PetEdgeGlow
              v-if="tab.team.active?.includes(pet.id) && pet.currentHp > 0"
              :active="
                i === index &&
                !detail &&
                !view.showLogDetail &&
                !store.isBattleEnd &&
                settings.battleMotion === 'standard'
              "
            />
            <button
              class="team-member"
              :aria-label="pet.isUnknown ? '未知精灵' : pet.name"
              @click="
                canSwitch(tab.id, pet.id)
                  ? emit('pet', pet.id)
                  : (detail = { start: j, side: tab.id === 'pets' ? 0 : 1 })
              "
            >
              <PortraitPet :pet="pet" :foe="tab.team.foe" />
            </button>
            <button
              class="info"
              :aria-label="(pet.isUnknown ? '未知精灵' : pet.name) + '详情'"
              @click="detail = { start: j, side: tab.id === 'pets' ? 0 : 1 }"
            >
              <i>i</i>
            </button>
          </div>
        </div>
        <div v-else class="extra" :inert="disabled(tab.id)"><slot name="extra" :tab="tab.id" :close="close" /></div>
      </div>
    </PortraitPager>
    <footer>
      <GameSettings><BattleSkinToggle v-if="!hideSkins" /></GameSettings>
      <button data-testid="do-nothing-button" :disabled="!canWait || waiting" @click="emit('wait')">
        <BattleGlyph name="wait" />空过
      </button>
      <button title="战斗日志" aria-label="战斗日志" @click="view.openLogDetail()">
        <BattleGlyph name="log" />日志
      </button>
      <button data-testid="surrender-button" :disabled="!canSurrender" class="escape" @click="emit('surrender')">
        <BattleGlyph name="flag" />逃跑
      </button>
    </footer>
  </section>
  <div class="portrait-tools" :inert="!!detail">
    <button class="volume" aria-label="静音" :aria-pressed="settings.mute" @click="settings.mute = !settings.mute">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M2 9h4l6-5v16l-6-5H2z" />
        <path v-if="settings.mute" d="m16 9 6 6m0-6-6 6" />
        <path v-else d="M16 8q4 4 0 8m3-11q7 7 0 14" />
      </svg>
    </button>
    <button v-if="training" aria-label="训练" @click="emit('training')"><BattleGlyph name="training" /></button>
    <button v-if="fullscreenSupported" :aria-label="fullscreen ? '退出全屏' : '进入全屏'" @click="emit('fullscreen')">
      <BattleGlyph name="fullscreen" />
    </button>
  </div>
  <Transition name="drawer">
    <PortraitDetails
      v-if="detail"
      :start="detail.start"
      :team="inspected?.members"
      :foe="inspected?.foe"
      :side="inspected?.side"
      :skills="skills"
      :actor="actor"
      @close="detail = undefined"
    />
  </Transition>
</template>
<style scoped>
.portrait-dock {
  position: absolute;
  inset: auto 0 0;
  margin: auto;
  width: min(100%, 390px);
  z-index: 70;
  height: var(--dock-height);
  display: grid;
  grid-template: 32px 52px minmax(0, 1fr) 43px / minmax(0, 1fr);
  background:
    repeating-linear-gradient(#18436329 0 1px, transparent 1px 5px),
    linear-gradient(#0b2339, #040f21 27%, #040d1c 90%, #0a1c30);
  border-top: 2px solid #90b6c8;
  box-shadow:
    0 -3px #040b15,
    inset 0 1px #194868;
  user-select: none;
}
button {
  cursor: pointer;
  touch-action: manipulation;
}
button:disabled {
  cursor: default;
}
button:enabled:active {
  filter: brightness(1.22);
}
button:focus-visible {
  outline: 2px solid #ffe86a;
  outline-offset: -2px;
}
.latest {
  display: flex;
  align-items: center;
  padding: 0 12px;
  gap: 7px;
  background: linear-gradient(#043452, #05111f 68%);
  border-bottom: 1px solid #20546b;
}
.latest :deep(.battle-summary) {
  flex: 1;
  min-width: 0;
  border: 0;
}
.latest > span {
  color: #ffeb81;
  max-width: 50%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
}
.latest svg {
  width: 16px;
  height: 16px;
  color: #56efff;
  pointer-events: none;
}
.battle-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 6px 7px;
  position: relative;
}
.battle-tabs:has(.wing button + button) {
  grid-template-columns: minmax(0, 1fr) 86px minmax(0, 1fr);
}
.battle-tabs:before {
  content: '';
  position: absolute;
  inset: 1px 0;
  background: linear-gradient(#2a465d, #0e2135 15%, #031023 55%, #0b1b2c);
  border: 1px solid #245166;
  border-radius: 8px;
}
.wing {
  display: flex;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  position: relative;
}
.battle-tabs button,
footer button,
.portrait-dock footer > :deep(button.gear) {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font: 15px var(--battle-title);
  color: #9bd7e8;
  position: relative;
  white-space: nowrap;
  flex: 1 0 auto;
  min-width: 60px;
}
.wing button[aria-pressed='false'] + button[aria-pressed='false']:before,
footer > button:not(:first-child):before {
  content: '';
  height: 52%;
  width: 1px;
  position: absolute;
  left: 0;
  background: #27536a;
}
.battle-tabs small {
  color: #75dccb;
  font: 12px/1 var(--battle-body);
}
.battle-tabs .fight-tab {
  font: italic 20px var(--battle-title);
  letter-spacing: 1px;
  color: #60e7f7;
  text-shadow: 1px 2px #001;
}
.battle-tabs button[aria-pressed='true'] {
  color: #56f5ff;
  background: linear-gradient(160deg, #48637a 0, #0b2238 37%, #062237 65%, #174764);
  border-radius: 7px;
  box-shadow: inset 0 0 0 1px #40eafb;
}
.battle-tabs button[aria-pressed='true']:after {
  content: '';
  position: absolute;
  bottom: 0;
  width: 55%;
  height: 3px;
  border-radius: 3px;
  background: #86ffff;
  box-shadow: 0 -2px 7px #14dadb;
}
.battle-tabs svg {
  width: 17px;
  height: 17px;
}
.fight-tab svg {
  width: 21px;
  height: 21px;
}
.commands {
  margin: 1px 0 2px;
  justify-content: center;
}
.commands :deep(.strip) {
  width: calc(100% - 32px);
}
.command-page {
  flex: none;
  width: 100%;
  height: 100%;
  padding: 0 5px;
}
.command-page[inert] {
  opacity: 0.52;
  pointer-events: none;
}
.skills,
.pets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px 8px;
  height: 100%;
  overflow: auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
}
.skills {
  padding: 2px 3px;
  gap: 11px 12px;
  grid-auto-rows: 82px;
}
.skills:has(.ultimate:nth-child(5):last-child) {
  grid-template-rows: repeat(2, minmax(80px, 1fr)) minmax(56px, 0.73fr);
}
.pets {
  grid-auto-rows: calc((100% - 14px) / 3);
}
.card {
  --ring: #43d7e3;
  border: 1px solid var(--ring);
  overflow: hidden;
  isolation: isolate;
  border-radius: 10px;
  position: relative;
  background:
    radial-gradient(ellipse 130% 105% at 91% 101%, transparent 69%, #c8edff0c 69.7%, #c8edff27 94%, #d3faff32),
    linear-gradient(165deg, #12233a 5%, #060f1f 50%, #0b1625 75%, #1d384c);
  box-shadow:
    inset 0 1px 1px #ffffff45,
    inset 1px 0 #bbffff16,
    0 2px 3px #0006;
}
.cast {
  display: flex;
  position: relative;
  align-items: center;
  width: 100%;
  height: 100%;
  gap: 9px;
  padding: 0 8px 0 11px;
  text-align: left;
  font: 13px/17px var(--battle-body);
  color: #ffe86a;
  text-shadow: 1px 1px #000;
}
.card:not(.ultimate) .cast:disabled,
footer button:disabled,
.battle-tabs button:disabled {
  opacity: 0.55;
}
.element {
  display: flex;
  position: relative;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 41px;
  flex: none;
}
.orb {
  width: 39px;
  height: 39px;
  border-radius: 50%;
  border: 1.5px solid #679dad;
  display: grid;
  place-items: center;
  background: #061527ad;
}
.strong .orb {
  border-color: #b0f5ff;
  box-shadow: 0 0 6px #5ad8ec;
}
.weak .orb {
  border-color: #647888;
}
.card:not(.ultimate) .element:before,
.card:not(.ultimate) .element:after {
  content: '';
  position: absolute;
  top: 19.5px;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 136px;
  height: 136px;
  border-radius: 50%;
  border: 1px solid #8ac9db21;
  pointer-events: none;
}
.card:not(.ultimate) .element:after {
  width: 126px;
  height: 126px;
  border-style: dashed;
}
.skill-data {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-rows: repeat(3, 20px);
  align-items: center;
}
.skill-data strong {
  font: 14px/18px var(--battle-title);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.skill-data > span {
  color: white;
  font: 13.5px/17px var(--battle-body);
  position: relative;
  display: grid;
  grid-template-columns: 34px 1fr;
}
.skill-data b {
  color: #ffe86a;
  font-weight: 500;
}
.skill-data > span:before {
  content: '';
  position: absolute;
  inset: -2px 0 auto -9px;
  height: 2px;
  background: linear-gradient(90deg, transparent, #12c8d8 42%, #125b71 77%, transparent);
}
.info {
  position: absolute;
  bottom: 0;
  right: 0;
  display: grid;
  place-items: end;
  padding: 0 7px 7px 0;
  width: 44px;
  height: 44px;
  color: #9bd9ec;
}
.info i {
  display: grid;
  place-items: center;
  border: 1.6px solid currentColor;
  border-radius: 50%;
  width: 19px;
  height: 19px;
  font: bold 14px/1 Arial;
}
.ultimate {
  grid-column: 1/-1;
}
.ultimate.ready {
  border-color: #97ffff;
  box-shadow:
    inset 0 0 0 1px #30ebf6,
    inset 0 0 14px #16e7ff70,
    0 0 4px #00e8fa61;
}
.ultimate .cast {
  padding: 0 36px 0 12px;
  gap: 9px;
}
.ultimate .element {
  width: auto;
  flex-direction: row;
  gap: 9px;
  color: #ffcc67;
  font: 14px var(--battle-title);
}
.ultimate .orb {
  width: 35px;
  height: 35px;
}
.ultimate .skill-data {
  grid-template: 22px 18px / auto 1fr;
  column-gap: 9px;
}
.ultimate strong {
  grid-column: 1/-1;
  font: 14px var(--battle-title);
}
.ultimate .skill-data > span {
  display: block;
  font-size: 11.5px;
  white-space: nowrap;
}
.ultimate .skill-data > span:before {
  height: 1px;
  left: 0;
}
.charge {
  border-left: 1px solid #345b70;
  padding-left: 10px;
  width: 74px;
  text-align: center;
  color: #a0c8db;
  font: 12px var(--battle-title);
}
.charge small {
  display: block;
  font: 12px var(--battle-body);
}
.ready :is(.element, .charge) {
  color: #95ffff;
}
.ultimate .info {
  height: 100%;
  padding-bottom: 0;
  align-items: center;
}
.pets .card:has(.pet-glow) {
  box-shadow:
    inset 0 0 11px color-mix(in srgb, var(--ring) 58%, transparent),
    0 0 6px color-mix(in srgb, var(--ring) 38%, transparent);
}
.pets .info {
  top: 0;
  bottom: auto;
  align-items: start;
  padding: 7px 7px 0 0;
}
.team-member {
  --portrait-size: 46px;
  display: grid;
  grid-template-columns: var(--portrait-size) minmax(0, 1fr);
  grid-template-rows: 22px 18px 5px;
  align-content: center;
  align-items: center;
  column-gap: 8px;
  padding: 0 10px 0 8px;
  width: 100%;
  height: 100%;
  text-align: left;
  text-shadow: 1px 1px #000;
}
.team-member:has(.rates) {
  grid-template-rows: 22px 18px 5px 20px;
}
.team-member :deep(.face) {
  grid-area: 1 / 1 / -1;
}
.team-member :deep(.name) {
  margin-right: 19px;
  font-size: 15px;
}
.team-member :deep(.hp) {
  white-space: nowrap;
}
.team-member :deep(.rates) {
  grid-area: 4 / 2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  font:
    bold 11px/14px Arial,
    sans-serif;
}
.team-member :deep(.rates span + span) {
  padding-left: 7px;
  border-left: 1px solid #396179;
}
.team-member :deep(.rates svg) {
  width: 13px;
  height: 13px;
}
.extra {
  height: 100%;
}
footer {
  display: flex;
  margin-top: 5px;
  border-top: 1px solid #40758c;
  background: linear-gradient(#17334b, #081422 50%, #050f1e);
}
footer > button,
.portrait-dock footer > :deep(button.gear) {
  flex: 1;
  color: #73e5f6;
  height: 100%;
}
footer > :deep(.gear:after) {
  content: '设置';
}
footer > button svg,
footer > :deep(.gear svg) {
  width: 19px;
  height: 19px;
}
footer .escape {
  color: #ffacaa;
}
.portrait-tools {
  position: absolute;
  z-index: 71;
  bottom: var(--dock-height);
  right: 3px;
  display: flex;
  color: #4ce8f7;
}
.portrait-tools button {
  width: 33px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: 6px;
}
.portrait-tools button:active,
.portrait-tools button:focus-visible {
  background: #35e5fc22;
  color: white;
}
.portrait-tools svg {
  width: 19px;
  height: 19px;
}

footer > :deep(button.gear) {
  background: none;
  border: 0;
  box-shadow: none;
  border-radius: 0;
}
</style>

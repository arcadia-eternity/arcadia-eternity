<script setup lang="ts">
import { Category } from '@arcadia-eternity/const'
import { Lightning } from '@element-plus/icons-vue'
import PartnerArt from './PartnerArt.vue'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { computed, onMounted, ref } from 'vue'
import {
  skillTrials,
  learnable,
  openingMember,
  slots,
  type roadWindow,
  type Journey,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { useGameDataStore } from '@/stores/gameData'
import { buildStatSteps, statList } from '@/utils/teamBuildComparison'
import { gameplayName } from '@/i18n/environment'
import ExpeditionSkill from './ExpeditionSkill.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import ExpeditionParty from './ExpeditionParty.vue'
import { skillName, skillUpgrades, rewardName, emblemName, stats } from './labels'

type Road = ReturnType<typeof roadWindow>
const props = defineProps<{
  content: ExpeditionContent
  current: Journey
  road: Road
  initialMember?: string
  initialMove?: string
}>()
type RoadAction = Parameters<Road['actions']['execute']>[0]
const emit = defineEmits<{ act: [action: RoadAction]; close: [] }>()
const data = useGameDataStore()
const run = computed(() => props.current.run)
const opening = computed(() => openingMember(run.value))
const inspected = ref(props.initialMember ?? opening.value?.id ?? run.value.lead)
const member = computed(() => run.value.team.find(m => m.id === inspected.value) ?? run.value.team[0])
const items = ref(false)
onMounted(() => {
  if (props.initialMove) {
    chooseMove(props.initialMove)
  }
})
const candidate = ref(props.initialMove ?? '')
const values = computed(() => buildStatSteps(member.value, data))
const moves = computed(() => learnable(props.content, props.current, member.value))
const trials = computed(() =>
  skillTrials(props.content, props.current.profile, member.value, props.current.run, skillName),
)
const occupied = computed(() => slots(props.content.index, member.value.skills))
const options = computed(() =>
  moves.value.flatMap(move => {
    const choices = props.road.moveOptions(member.value, move)
    return choices.equip || choices.replace.length ? [{ move, ...choices }] : []
  }),
)
const choice = computed(() => options.value.find(option => option.move === candidate.value))
const replacing = ref<string>()
const canConfirm = computed(
  () =>
    choice.value &&
    (replacing.value === ''
      ? choice.value.equip
      : replacing.value !== undefined && choice.value.replace.includes(replacing.value)),
)
function chooseMove(move: string) {
  candidate.value = move
  replacing.value = choice.value?.equip ? '' : undefined
}
const hint = computed(() => props.content.companions.hint(member.value))
const item = props.content.rewards.item
const inactive = computed(() =>
  [...new Set(Object.values(member.value.gems).flat())].filter(s => !member.value.skills.includes(s)),
)
function select(key: string) {
  selectedSlot.value = undefined
  inspected.value = key
  chooseMove('')
}
const selectedSlot = ref<number>()
function isClimax(move: string) {
  return props.content.index.getSkill(move).category === Category.Climax
}
const cells = computed(() =>
  [false, true].flatMap(climax => {
    const equipped = member.value.skills.filter(move => isClimax(move) === climax)
    const limit = climax ? occupied.value.climaxMax : occupied.value.normalMax
    return Array.from({ length: Math.max(equipped.length, limit) }, (_, i) => {
      const move = equipped[i] ?? ''
      const accepts = (option: (typeof options.value)[number]) =>
        move ? option.replace.includes(move) : option.equip && isClimax(option.move) === climax
      return { move, climax, accepts, active: options.value.some(accepts) }
    })
  }),
)
const selectedCell = computed(() => (selectedSlot.value === undefined ? undefined : cells.value[selectedSlot.value]))
function pickSlot(index: number) {
  const cell = cells.value[index]
  if (!cell.active || (choice.value && !cell.accepts(choice.value))) return
  selectedSlot.value = selectedSlot.value === index ? undefined : index
  replacing.value = selectedCell.value?.move
  if (canConfirm.value) equip()
}
function pickMove(move: string) {
  candidate.value = candidate.value === move ? '' : move
  if (canConfirm.value) equip()
}
function equip() {
  if (!canConfirm.value) return
  const id = member.value.id
  emit(
    'act',
    replacing.value
      ? props.road.replaceNewMove(id, candidate.value, replacing.value)
      : props.road.equip(id, candidate.value),
  )
}
</script>
<template>
  <div v-if="!initialMove" class="squad">
    <aside class="profile">
      <div class="identity">
        <ExpeditionMemberHeader :member="member" />
        <PartnerArt :key="member.id" :species="member.species" />
        <span>{{ gameplayName('nature', member.nature, data.getNature(member.nature)?.name) }}</span>
        <button :disabled="!road.actions.canExecute(road.lead(member.id))" @click="emit('act', road.lead(member.id))">
          设为首发
        </button>
      </div>
      <div class="traits">
        <span v-if="member.ability"
          >特性 <strong>{{ emblemName(member.ability) }}</strong></span
        >
        <span
          >纹章 <strong>{{ member.emblem ? emblemName(member.emblem) : '无' }}</strong></span
        >
      </div>
    </aside>
    <div class="sheet">
      <nav aria-label="精灵资料">
        <button :aria-pressed="!items" @click="items = false">能力</button>
        <button :aria-pressed="items" @click="items = true">宝石与遗物</button>
      </nav>
      <template v-if="!items">
        <p v-if="hint">{{ hint }}</p>
        <p v-for="trial in trials" :key="trial.skill">{{ skillName(trial.skill) }} · {{ trial.hint }}</p>
        <table>
          <thead>
            <tr>
              <th></th>
              <th v-for="stat in statList" :key="stat">{{ stats[stat] }}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>能力值</th>
              <td v-for="stat in statList" :key="stat">{{ values[stat]?.total ?? '—' }}</td>
            </tr>
            <tr>
              <th>学习力</th>
              <td v-for="stat in statList" :key="stat">{{ member.evs[stat] }}</td>
            </tr>
          </tbody>
        </table>
        <h4>
          技能
          <small
            >普通 {{ occupied.normal }}/{{ occupied.normalMax }} · 必杀 {{ occupied.climax }}/{{
              occupied.climaxMax
            }}</small
          >
        </h4>
        <div class="loadout">
          <div class="moves slots">
            <component
              v-for="(cell, i) in cells"
              :key="i"
              :is="cell.active ? 'button' : 'div'"
              class="slot"
              :class="{ 'equipped-move': cell.move, empty: !cell.move, critical: cell.climax }"
              :aria-pressed="cell.active ? selectedSlot === i : undefined"
              :disabled="(cell.active && choice && !cell.accepts(choice)) || undefined"
              @click="pickSlot(i)"
            >
              <span v-if="cell.climax" class="critical-title"><Lightning aria-hidden="true" />必杀技</span>
              <ExpeditionSkill large-icon v-if="cell.move" :content="content" :member="member" :move="cell.move" />
              <span v-else>{{ cell.active ? '＋ 装入空槽' : cell.climax ? '未装备' : '空槽' }}</span>
            </component>
          </div>
          <div v-if="options.length" class="moves">
            <h5>可装备</h5>
            <button
              v-for="option in options"
              :key="option.move"
              :aria-pressed="candidate === option.move"
              :disabled="selectedCell && !selectedCell.accepts(option)"
              @click="pickMove(option.move)"
            >
              <ExpeditionSkill
                large-icon
                :content="content"
                :member="member"
                :move="option.move"
                :replacing="selectedCell?.accepts(option) ? replacing : undefined"
              />
            </button>
          </div>
        </div>
      </template>
      <template v-else>
        <p v-if="!inactive.length && !Object.keys(member.partnerGems ?? {}).length && !Object.keys(run.relics).length">
          暂无宝石与遗物
        </p>
        <p v-for="s in inactive" :key="s">
          未装备 · {{ skillName(s) }} ·
          {{
            skillUpgrades(member, s)
              .map(key => item(key).title)
              .join('、')
          }}
        </p>
        <template v-if="member.partnerGems">
          <h4>精灵宝石</h4>
          <div class="traits">
            <span v-for="(count, key) in member.partnerGems" :key="key">
              <ItemIcon :icon="rewardIcon('partner.' + key)" />
              <strong>{{ item('partner.' + key).title }} × {{ count }}</strong>
              {{ item('partner.' + key).partnerGem?.describe(member, count) }}
            </span>
          </div>
        </template>
        <section v-if="Object.keys(run.relics).length" class="team-relics" aria-label="队伍遗物">
          <h4>队伍遗物</h4>
          <div class="traits">
            <span v-for="(count, key) in run.relics" :key="key">
              <ItemIcon :icon="rewardIcon(key)" />
              {{ rewardName(key) }} <strong>× {{ count }}</strong>
            </span>
          </div>
        </section>
      </template>
    </div>
    <ExpeditionParty :run="run" :selected="member.id" @select="select" />
  </div>
  <ExpeditionSelection v-else :title="'装备技能 · ' + member.name" @close="emit('close')">
    <ExpeditionMemberHeader :member="member" />
    <div class="selection-grid">
      <section class="selection-options">
        <h3>可装备</h3>
        <button
          v-for="option in options"
          :key="option.move"
          :aria-pressed="candidate === option.move"
          @click="chooseMove(option.move)"
        >
          <ExpeditionSkill
            :content="content"
            :member="member"
            :move="option.move"
            :replacing="candidate === option.move ? replacing : undefined"
          />
        </button>
      </section>
      <section v-if="choice" class="selection-options">
        <h3>{{ choice.replace.length ? '选择要替换的技能' : '已装备' }}</h3>
        <button v-if="choice.equip && choice.replace.length" :aria-pressed="replacing === ''" @click="replacing = ''">
          装入空槽
        </button>
        <button v-for="old in choice.replace" :key="old" :aria-pressed="replacing === old" @click="replacing = old">
          <ExpeditionSkill :content="content" :member="member" :move="old" />
        </button>
        <template v-if="!choice.replace.length">
          <ExpeditionSkill v-for="s in member.skills" :key="s" :content="content" :member="member" :move="s" />
        </template>
      </section>
    </div>
    <template #actions>
      <button :disabled="!canConfirm" @click="equip">
        {{
          replacing
            ? '替换 ' + skillName(replacing)
            : candidate && replacing === ''
              ? '装入 ' + skillName(candidate)
              : '确认装备'
        }}
      </button>
    </template>
  </ExpeditionSelection>
</template>
<style scoped>
.squad {
  display: grid;
  gap: 1rem;
  min-width: 0;
  max-width: 80rem;
  margin: auto;
  grid-template-columns: minmax(15rem, 31%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
}
.squad > .party-strip {
  grid-column: 1/-1;
  position: static;
  justify-content: safe center;
  padding: 0.65rem 0;
  border-top: 1px solid #34536e;
}
.squad > .party-strip :deep(button) {
  flex: 1 0 auto;
  max-width: 16rem;
  justify-content: center;
}
.squad > .party-strip :deep(button[aria-pressed='true']) {
  box-shadow: inset 0 -3px #54ebff;
}
.profile .identity {
  gap: 1rem;
}
.profile,
.sheet {
  overflow: auto;
  min-width: 0;
}
.profile {
  padding: 0.75rem;
  background: #132e48;
  border-radius: 1rem;
}
.profile .identity {
  flex-direction: column;
}
.profile .identity button {
  margin: 0;
  width: 100%;
}
.profile .partner-art {
  width: 100%;
  height: clamp(8rem, 36vh, 23rem);
  background: radial-gradient(ellipse, #34749b, transparent 70%);
}
nav,
.loadout {
  display: flex;
  gap: 0.6rem;
}
.loadout .moves {
  flex: 1;
  min-width: 0;
  align-content: start;
}
h5 {
  grid-column: 1/-1;
  margin: 0;
  color: #9eedff;
}
.sheet {
  padding: 4px;
}
.team-relics {
  grid-column: 1 / -1;
  max-height: 8rem;
  overflow: auto;
  margin-top: 4px;
  padding: 6px 10px;
  border-top: 1px solid #426079;
}
.team-relics h4 {
  margin: 0;
}
.identity,
.traits,
h4 {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
h3,
h4 {
  font-weight: 800;
}
h3 {
  font-size: 1.36em;
}
h4 {
  margin: 1em 0 0.5em;
  font-size: 1.12em;
}
.identity button,
h4 button {
  margin-left: auto;
}
.traits {
  margin: 8px 0;
  gap: 6px 26px;
}
table {
  width: 100%;
  text-align: center;
  background: #071626b8;
  border-radius: 10px;
  line-height: 2;
  margin-top: 0.8rem;
}
thead,
tbody tr:last-child {
  color: #9eedff;
}
tr th:first-child {
  width: 4.6em;
}
.moves {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
  gap: 12px;
}
.equipped-move,
.moves button {
  text-align: left;
  padding: 1rem;
  border: 1px solid #365873;
  border-radius: 0.75rem;
  background: #142e47;
}
.moves :deep(.skill-facts) {
  gap: 0.55rem;
}
.moves :deep(.skill-facts > strong) {
  font-size: 1.15em;
}
.moves :deep(.skill-metrics) {
  font-size: 0.9em;
}
.moves button:not(:disabled):hover {
  border-color: #7bdeff;
}
.loadout {
  flex-direction: column;
  container-type: inline-size;
}
.moves.slots {
  grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 0.78fr);
  gap: 0.55rem;
}
.slots .slot {
  min-width: 0;
  min-height: 9rem;
  padding: 0.8rem;
  border-radius: 0.8rem;
  border: 2px solid #447697;
  background: linear-gradient(#1c4463, #13314c);
  box-shadow:
    inset 0 2px #ffffff18,
    0 3px #061626;
  overflow-wrap: anywhere;
}
.slots .empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #a5c5dc;
  background: #0b2034;
  border: 2px dashed #386080;
  box-shadow: inset 0 3px 8px #03111e80;
}
.slots .critical {
  grid-column: 3;
  grid-row: 1/3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  border: 2px solid #d69942;
  background: linear-gradient(#553b35, #281f32);
  color: #ffe2aa;
}
.critical-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  color: #ffcf68;
  font-weight: 900;
}
.critical-title svg {
  width: 2rem;
  height: 2rem;
}
.empty .critical-title svg {
  width: 3.5rem;
  height: 3.5rem;
}
.slots button[aria-pressed='true'] {
  border-color: #67faff;
  box-shadow: inset 0 0 0 2px #138eaf;
}
.slots :deep(.skill-metrics) {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  gap: 0.2rem 0.45rem;
}
.slots :deep(.skill-metrics > span) {
  border: none;
  padding: 0;
  background: none;
}
@container (width < 690px) {
  .moves.slots {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }
  .slots .critical {
    grid-column: 1/-1;
    grid-row: auto;
    min-height: 4rem;
    flex-direction: row;
  }
  .critical-title {
    flex-direction: row;
  }
  .empty .critical-title svg {
    width: 1.6rem;
    height: 1.6rem;
  }
}
@container (width < 470px) {
  .moves.slots .slot {
    padding: 0.5rem;
    font-size: 0.85rem;
  }
  .slots :deep(.skill-metrics svg) {
    display: none;
  }
  .slots :deep(.skill-metrics) {
    display: flex;
  }
  .slots .critical:not(.empty) {
    flex-direction: column;
  }
}
.sheet p {
  color: #c1d6e7;
  margin-top: 0.6em;
}
@media (width < 730px) {
  .squad {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    height: auto;
    min-height: 100%;
  }
  .squad > .party-strip {
    position: sticky;
    bottom: -1rem;
    top: auto;
  }
  .profile .identity {
    display: grid;
    grid-template-columns: minmax(0, 34%) 1fr;
    gap: 0.4rem 0.75rem;
  }
  .profile .partner-art {
    grid-column: 1;
    grid-row: 1/4;
    height: 8rem;
  }
  .profile :deep(.portrait) {
    display: none;
  }
  .profile :deep(.member-header) {
    padding: 0;
  }
  .profile .identity button {
    width: fit-content;
    padding: 0.35rem 0.7rem;
  }
  .profile .traits {
    margin: 0.65rem 0 0;
    justify-content: center;
  }
  .squad {
    gap: 0.6rem;
  }
  .sheet,
  .profile {
    overflow: visible;
  }
  .sheet {
    padding: 0;
  }
  table {
    font-size: clamp(0.75rem, 3.6vw, 1rem);
  }
  .moves {
    grid-template-columns: minmax(0, 1fr);
  }
  .moves .equipped-move,
  .moves button {
    padding: 0.75rem;
  }
  .moves :deep(.skill-facts) {
    gap: 0.35rem;
  }
  .squad > .party-strip :deep(button) {
    flex-direction: column;
    flex-basis: 6rem;
    padding: 0.25rem;
    font-size: 0.8rem;
    gap: 0.12rem;
  }
  .squad > .party-strip :deep(b),
  .squad > .party-strip :deep(small) {
    justify-content: center;
    white-space: nowrap;
  }
  .squad > .party-strip :deep(b svg) {
    display: none;
  }
}

@media (width >= 730px) {
  .squad > .party-strip :deep(.party-avatar) {
    width: 4rem;
    height: 4rem;
  }
  .squad > .party-strip :deep(button) {
    gap: 0.8rem;
    background: linear-gradient(#244d70, #112e49);
    border-radius: 0.85rem;
  }
  .squad > .party-strip :deep(button[aria-pressed='true']) {
    background: linear-gradient(#277794, #12435b);
    border-color: #84edff;
  }
}
.slots .critical :deep(.badge) {
  border-color: #ffcd69;
  background: #382235;
}

.squad > .party-strip:has(button:nth-child(4)) :deep(button) {
  flex: 1 1 0;
  min-width: 0;
  padding-inline: 0.15rem;
}
@media (width < 1320px) {
  .squad > .party-strip:has(button:nth-child(4)) :deep(button) {
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b),
  .squad > .party-strip:has(button:nth-child(4)) :deep(small) {
    justify-content: center;
    flex-wrap: wrap;
  }
}
@media (width < 850px) {
  .squad > .party-strip:has(button:nth-child(4)) {
    gap: 0.2rem;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(button) {
    position: relative;
    padding: 0.35rem 0;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(button > span:last-child) {
    width: 90%;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b),
  .squad > .party-strip:has(button:nth-child(4)) :deep(small) {
    font-size: 0;
    gap: 0;
    height: 0;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(small > *) {
    display: none;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b svg) {
    display: block;
    position: absolute;
    top: 0;
    right: 0;
    font-size: 1rem;
    color: #ffe371;
    background: #0b233e;
    border-radius: 3px;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(.party-avatar) {
    width: 40px;
    height: 40px;
  }
}
</style>

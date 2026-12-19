<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { skillName, skillUpgrades, rewardName, emblemName, stats } from './labels'

type Road = ReturnType<typeof roadWindow>
const props = defineProps<{ content: ExpeditionContent; current: Journey; road: Road }>()
const emit = defineEmits<{ act: [action: Parameters<Road['actions']['execute']>[0]] }>()
const data = useGameDataStore()
const run = computed(() => props.current.run)
const opening = computed(() => openingMember(run.value))
const inspected = ref(opening.value?.id ?? run.value.lead)
const member = computed(() => run.value.team.find(m => m.id === inspected.value) ?? run.value.team[0])
const picked = ref('')
const sheet = ref<HTMLElement>()
const choices = ref<HTMLElement>()
const species = computed(() => props.content.index.getSpecies(member.value.species))
const values = computed(() => buildStatSteps(member.value, data))
const moves = computed(() => learnable(props.content, props.current, member.value))
const trials = computed(() =>
  skillTrials(props.content, props.current.profile, member.value, props.current.run, skillName),
)
const occupied = computed(() => slots(props.content.index, member.value.skills))
const options = computed(() => moves.value.filter(s => props.road.actions.canExecute(action(s))))
const hint = computed(() => props.content.companions.hint(member.value))
const item = props.content.rewards.item
const inactive = computed(() =>
  [...new Set(Object.values(member.value.gems).flat())].filter(s => !member.value.skills.includes(s)),
)
function select(key: string) {
  inspected.value = key
  picked.value = ''
  if (sheet.value) sheet.value.scrollTop = 0
}
function action(key: string) {
  return picked.value === '$empty'
    ? props.road.equip(member.value.id, key)
    : props.road.replace(member.value.id, picked.value, key)
}
function replace(key: string) {
  emit('act', action(key))
  picked.value = ''
}
function removeSelected() {
  emit('act', props.road.remove(member.value.id, picked.value))
  picked.value = ''
}
watch(
  picked,
  key => {
    if (key) choices.value?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)
function moveInfo(id: string) {
  const base = props.content.index.getSkill(id)
  const current = member.value
  const after =
    picked.value && !current.skills.includes(id)
      ? {
          ...current,
          skills:
            picked.value === '$empty'
              ? [...current.skills, id]
              : current.skills.map(s => (s === picked.value ? id : s)),
        }
      : current
  const value = props.content.rewards.preview?.(after, id) ?? base
  return [value.power && '威力 ' + value.power, '怒耗 ' + value.rage, value.priority && '先制 ' + value.priority]
    .filter(Boolean)
    .join(' · ')
}
</script>
<template>
  <div class="squad">
    <div class="team" role="group" aria-label="队员">
      <button v-for="m in run.team" :key="m.id" :aria-pressed="m.id === member.id" @click="select(m.id)">
        <PetIcon aria-hidden="true" :species="data.getSpecies(m.species)" :id="data.getSpecies(m.species)?.num" />
        <span
          >{{ m.id === opening?.id ? '首发 ' : '' }}{{ m.name }} Lv.{{ m.level
          }}<small>体力 {{ Math.ceil(m.hp * 100) }}%</small>
          <meter min="0" max="1" low=".3" high=".6" optimum="1" :value="m.hp" aria-hidden="true"
        /></span>
      </button>
    </div>
    <div ref="sheet" class="sheet">
      <div class="identity">
        <ElementIcon :element="species.element" />
        <h3>{{ member.name }}</h3>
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
      <div class="moves">
        <button
          v-for="s in member.skills"
          :key="s"
          :disabled="
            !road.actions.canExecute(road.remove(member.id, s)) &&
            !moves.some(k => road.actions.canExecute(road.replace(member.id, s, k)))
          "
          :aria-pressed="picked === s"
          @click="picked = picked === s ? '' : s"
        >
          <b>{{ skillName(s) }}</b><span>{{ moveInfo(s) }}</span>
          <small v-for="key in skillUpgrades(member, s)" :key="key"
            >{{ item(key).title }} · {{ item(key).detail }}</small
          >
        </button>
        <button
          v-if="moves.some(s => road.actions.canExecute(road.equip(member.id, s)))"
          :aria-pressed="picked === '$empty'"
          @click="picked = picked === '$empty' ? '' : '$empty'"
        >
          装备新招
        </button>
      </div>
      <section v-if="picked" ref="choices" class="options">
        <h4>
          {{ picked === '$empty' ? '装备新招' : '替换' + skillName(picked) }}
          <button
            v-if="picked !== '$empty' && road.actions.canExecute(road.remove(member.id, picked))"
            @click="removeSelected"
          >
            卸下并留空
          </button>
          <button @click="picked = ''">取消</button>
        </h4>
        <div class="moves">
          <button v-for="s in options" :key="s" @click="replace(s)">
            <b>{{ skillName(s) }}</b><span>{{ moveInfo(s) }}</span>
            <small v-for="key in skillUpgrades(member, s)" :key="key">{{ item(key).title }}</small>
          </button>
        </div>
      </section>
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
            <strong>{{ item('partner.' + key).title }} × {{ count }}</strong>
            {{ item('partner.' + key).partnerGem?.describe(member, count) }}
          </span>
        </div>
      </template>
    </div>
    <section v-if="Object.keys(run.relics).length" class="team-relics" aria-label="队伍遗物">
      <h4>队伍遗物</h4>
      <div class="traits">
        <span v-for="(count, key) in run.relics" :key="key">
          {{ rewardName(key) }} <strong>× {{ count }}</strong>
        </span>
      </div>
    </section>
  </div>
</template>
<style scoped>
.squad {
  display: grid;
  grid-template-columns: minmax(230px, 28%) 1fr;
  grid-template-rows: minmax(0, 1fr);
  column-gap: 3%;
  min-height: 0;
}
.team,
.sheet {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px;
}
.team {
  display: flex;
  flex-direction: column;
  gap: 9px;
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
.team button {
  display: flex;
  text-align: left;
  align-items: center;
  gap: 10px;
  flex: none;
  padding: 9px;
}
.team span {
  flex: 1;
}
.team meter {
  width: 100%;
  display: block;
  height: 12px;
}
.pet-icon {
  height: 3.3em;
  width: 3.3em;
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
  line-height: 1.75;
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
  grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr));
  gap: 8px;
}
.moves button {
  text-align: left;
  padding: 10px 14px;
}
.moves button:disabled {
  opacity: 1;
}
.moves b {
  display: block;
  font-size: 1.04em;
}
.moves span {
  font-size: 0.9em;
  color: #c4d9e7;
  font-weight: 500;
}
.options {
  padding: 6px 12px 12px;
  background: #193e55;
  border-radius: 12px;
}
.options h4 {
  margin-top: 0;
}
.sheet p {
  color: #c1d6e7;
  margin-top: 0.6em;
}
@container (width < 730px) {
  .squad {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: 4px;
  }
  .team {
    flex-direction: row;
    gap: 6px;
  }
  .team button {
    font-size: 14px;
    gap: 4px;
    padding: 5px 8px;
  }
  .pet-icon {
    width: 2.25em;
    height: 2.25em;
  }
  .identity,
  .traits {
    gap: 8px;
  }
  .identity button {
    padding-inline: 10px;
  }
  .moves {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .moves button {
    padding: 6px;
  }
}
</style>

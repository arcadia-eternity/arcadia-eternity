<script setup lang="ts">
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
const emit = defineEmits<{ act: [action: RoadAction]; equip: [action: RoadAction] }>()
const data = useGameDataStore()
const run = computed(() => props.current.run)
const opening = computed(() => openingMember(run.value))
const inspected = ref(props.initialMember ?? opening.value?.id ?? run.value.lead)
const member = computed(() => run.value.team.find(m => m.id === inspected.value) ?? run.value.team[0])
const editing = ref(false)
onMounted(() => {
  if (props.initialMove) {
    chooseMove(props.initialMove)
    editing.value = true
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
  inspected.value = key
  chooseMove('')
}
function closeEditor() {
  editing.value = false
  chooseMove('')
}
function equip() {
  if (!canConfirm.value) return
  const id = member.value.id
  emit(
    'equip',
    replacing.value
      ? props.road.replaceNewMove(id, candidate.value, replacing.value)
      : props.road.equip(id, candidate.value),
  )
}
</script>
<template>
  <div class="squad">
    <ExpeditionParty :run="run" :selected="member.id" @select="select" />
    <div class="sheet">
      <div class="identity">
        <ExpeditionMemberHeader :member="member" />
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
        <div v-for="s in member.skills" :key="s" class="equipped-move">
          <ExpeditionSkill :content="content" :member="member" :move="s" />
        </div>
        <button v-if="options.length" type="button" @click="editing = true">装备技能</button>
      </div>
      <ExpeditionSelection v-if="editing" :title="'装备技能 · ' + member.name" @close="closeEditor">
        <ExpeditionParty :run="run" :selected="member.id" @select="select" />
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
            <button
              v-if="choice.equip && choice.replace.length"
              :aria-pressed="replacing === ''"
              @click="replacing = ''"
            >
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
    </div>
    <section v-if="Object.keys(run.relics).length" class="team-relics" aria-label="队伍遗物">
      <h4>队伍遗物</h4>
      <div class="traits">
        <span v-for="(count, key) in run.relics" :key="key">
          <ItemIcon :icon="rewardIcon(key)" />
          {{ rewardName(key) }} <strong>× {{ count }}</strong>
        </span>
      </div>
    </section>
  </div>
</template>
<style scoped>
.squad {
  display: grid;
  gap: 0.5rem;
  min-width: 0;
}
.sheet {
  padding: 5px;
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
.equipped-move,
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
.sheet p {
  color: #c1d6e7;
  margin-top: 0.6em;
}
@media (width < 730px) {
  .identity,
  .traits {
    gap: 8px;
  }
  .identity button {
    padding-inline: 10px;
  }
  .moves {
    grid-template-columns: minmax(0, 1fr);
  }
  .moves button {
    padding: 6px;
  }
}
</style>

<script setup lang="ts">
import PartyPosition from './PartyPosition.vue'
import HiddenLearning from './HiddenLearning.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import ExpeditionBag from './ExpeditionBag.vue'
import BagSlots from './BagSlots.vue'
import BagMoves from './BagMoves.vue'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { computed, ref } from 'vue'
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
import ExpeditionSelection from './ExpeditionSelection.vue'
import { skillName, skillUpgrades, rewardName, stats } from './labels'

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
const values = computed(() => buildStatSteps(member.value, data))
const natureEffects = computed(() => {
  const multipliers = data.getNature(member.value.nature)?.multipliers
  return statList.map(stat => {
    const percent = Math.round(((multipliers?.[stat] ?? 1) - 1) * 10000) / 100
    return { stat, percent, tone: percent > 0 ? 'boost' : percent < 0 ? 'penalty' : undefined }
  })
})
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
const hint = computed(() => props.content.companions.hint(member.value))
const item = props.content.rewards.item
const gemMoves = computed(() => [...new Set(Object.values(member.value.gems).flat())])
const sorting = ref(false)
const picked = ref<{ index: number; move: string }>()
function selectMember(id: string) {
  inspected.value = id
  sorting.value = false
}

function showItems() {
  items.value = true
  sorting.value = false
}

function toggleSorting() {
  sorting.value = !sorting.value
  picked.value = undefined
}
function swap(index: number, move: string) {
  if (!picked.value) {
    picked.value = { index, move }
    return
  }
  const first = picked.value.move
  picked.value = undefined
  if (first !== move) emit('act', props.road.swapMoves(member.value.id, first, move))
}
function equip(move: string, old: string) {
  const id = member.value.id
  emit('act', old ? props.road.replaceNewMove(id, move, old) : props.road.equip(id, move))
}
</script>
<template>
  <ExpeditionSelection v-if="initialMove" :title="'装备技能 · ' + member.name" @close="emit('close')">
    <ExpeditionBag :run="run" :member="member" locked>
      <BagMoves
        :content="content"
        :member="member"
        :options="options"
        :initial-move="initialMove"
        confirm="learn"
        @equip="equip"
      />
    </ExpeditionBag>
  </ExpeditionSelection>
  <ExpeditionBag v-else :run="run" :member="member" @select="selectMember">
    <template #profile>
      <PartyPosition
        :position="run.team.indexOf(member)"
        :size="run.team.length"
        @move="emit('act', road.reorder(member.id, $event))"
      />
    </template>
    <nav aria-label="精灵资料">
      <button class="seer-tab" :aria-pressed="!items" @click="items = false">能力</button>
      <button class="seer-tab" :aria-pressed="items" @click="showItems">宝石与遗物</button>
    </nav>
    <template v-if="!items">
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
            <td v-for="{ stat, percent, tone } in natureEffects" :key="stat" :class="tone">
              {{ values[stat]?.total ?? '—' }}<span v-if="percent">{{ percent > 0 ? '↑' : '↓' }}</span>
            </td>
          </tr>
          <tr>
            <th>性格</th>
            <td v-for="{ stat, percent, tone } in natureEffects" :key="stat" :class="tone">
              {{ percent ? (percent > 0 ? '+' : '') + percent + '%' : '—' }}
            </td>
          </tr>
          <tr>
            <th>资质</th>
            <td v-for="stat in statList" :key="stat">{{ member.ivs[stat] }}</td>
          </tr>
          <tr>
            <th>学习力</th>
            <td v-for="stat in statList" :key="stat">{{ member.evs[stat] }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="hint">{{ hint }}</p>
      <h4 class="moves-head">
        技能
        <small
          >普通 {{ occupied.normal }}/{{ occupied.normalMax }} · 必杀 {{ occupied.climax }}/{{
            occupied.climaxMax
          }}</small
        >
        <button
          class="seer-tab seer-tab--gold"
          v-if="occupied.normal > 1"
          type="button"
          :aria-pressed="sorting"
          @click="toggleSorting"
        >
          {{ sorting ? '完成' : '调整顺序' }}
        </button>
        <small v-if="sorting">{{ picked ? '选择要互换的技能' : '选择两个技能互换位置' }}</small>
      </h4>
      <BagSlots
        v-if="sorting"
        :member="member"
        :content="content"
        :selected="picked?.index"
        :active="(move, climax) => !!move && !climax"
        @pick="swap"
      />
      <BagMoves v-else :key="member.id" :content="content" :member="member" :options="options" @equip="equip" />
      <section v-if="trials.length" aria-label="隐藏技能学习方式">
        <h4 class="seer-section-title">隐藏技能</h4>
        <details v-for="trial in trials" :key="trial.skill">
          <summary>
            <strong>{{ skillName(trial.skill) }}</strong><small v-if="trial.forms && content.world">
              · {{ trial.forms.map(content.world.name).join('、') }}专属</small
            >
            · {{ trial.hint }}<span v-if="trial.acquisition">；或{{ trial.acquisition }}</span>
          </summary>
          <ExpeditionSkill :content="content" :member="member" :move="trial.skill" />
        </details>
      </section>
      <HiddenLearning v-else :content="content" :profile="current.profile" :species="member.species" />
    </template>
    <template v-else>
      <div class="gems">
        <BagSlots :content="content" :member="member" constellation />
        <div class="gem-notes">
          <h4 class="seer-section-title">招式宝石</h4>
          <p v-if="!gemMoves.length">获得招式宝石后，强化对应的技能。</p>
          <section v-for="move in gemMoves" :key="move">
            <strong>{{ skillName(move) }}</strong>
            <small v-if="!member.skills.includes(move)">未装备</small>
            <div v-for="id in skillUpgrades(member, move)" :key="id" class="gem">
              <span class="seer-socket charged"><ItemIcon :icon="rewardIcon(id, item(id).gem?.family)" /></span>
              <div>
                <b>{{ item(id).title }}</b>
                <p>{{ item(id).detail }}</p>
              </div>
            </div>
          </section>
          <h4 class="seer-section-title">精灵宝石</h4>
          <p v-if="!Object.keys(member.partnerGems ?? {}).length">暂无精灵宝石</p>
          <div v-for="(count, key) in member.partnerGems" :key="key" class="gem">
            <span class="seer-socket charged"><ItemIcon :icon="rewardIcon('partner.' + key)" /></span>
            <div>
              <b>{{ item('partner.' + key).title }} × {{ count }}</b>
              <p>{{ item('partner.' + key).partnerGem?.describe(member, count) }}</p>
            </div>
          </div>
        </div>
      </div>
      <section class="team-relics" aria-label="队伍遗物">
        <h4 class="seer-section-title">队伍遗物</h4>
        <p v-if="!Object.keys(run.relics).length">暂无队伍遗物</p>
        <div class="traits">
          <span v-for="(count, key) in run.relics" :key="key">
            <ItemIcon :icon="rewardIcon(key)" />
            {{ rewardName(key) }} <strong>× {{ count }}</strong>
          </span>
        </div>
      </section>
    </template>
  </ExpeditionBag>
</template>
<style scoped>
nav {
  display: flex;
  justify-content: center;
  gap: 0.7em;
  margin-bottom: 0.6em;
}
nav .seer-tab {
  min-width: 8em;
  min-height: 36px;
}
h4 {
  margin: 0.85em 0 0.55em;
}
.moves-head {
  display: flex;
  align-items: center;
  gap: 0.5em;
  flex-wrap: wrap;
  color: var(--seer-light);
  font: 1.16em var(--seer-title);
}
.moves-head small {
  font: 0.74em var(--seer-body);
}
.moves-head button {
  margin-left: auto;
}
details {
  padding-block: 0.24em;
}
summary {
  cursor: pointer;
  color: var(--seer-sub);
  font-size: 0.92em;
}
summary::marker {
  color: var(--seer-light);
}
summary strong {
  color: #ffdf6b;
}
details[open] > .skill-facts {
  margin: 0.5rem 1em;
}
table {
  width: 100%;
  line-height: 1.85;
  text-align: center;
  font-size: 0.95em;
  border-block: 1px solid #158b9b;
}
th {
  padding-block: 4px;
  color: var(--seer-light);
  font: 1em var(--seer-title);
}
th,
td {
  border-bottom: 1px solid #1c394a;
}
tbody tr:first-child td {
  font: 1.12em var(--seer-number);
}
.boost {
  color: #b1ff5e;
}
.penalty {
  color: #ff8886;
}
tbody tr:last-child {
  color: #9eedff;
}
p {
  color: var(--seer-sub);
}
.gems {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  gap: 1em;
}
.gem-notes {
  align-self: center;
}
.gem-notes > p,
.team-relics > p {
  text-align: center;
}
.gem-notes small {
  color: #ff9878;
  margin-left: 0.5em;
}
.gem {
  display: flex;
  gap: 0.9em;
  align-items: center;
  margin: 0.8em 0.4em;
}
.gem b {
  color: var(--seer-gold);
}
.gem p {
  font-size: 0.9em;
}
.traits {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7em 1.5em;
}
.traits > span {
  display: flex;
  gap: 0.4em;
  align-items: center;
}
@media (width < 730px) {
  table {
    font-size: clamp(11px, 3.35vw, 15px);
  }
  nav .seer-tab {
    min-width: 0;
    flex: 1;
  }
}
</style>

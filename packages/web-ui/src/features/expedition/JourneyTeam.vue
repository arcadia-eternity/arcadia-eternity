<script setup lang="ts">
import FusionLoadout from './FusionLoadout.vue'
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
  effectiveIvs,
  fusionOptions,
  expeditionTeam,
  skillTrials,
  learnable,
  openingMember,
  slots,
  type roadWindow,
  type Journey,
  type ExpeditionContent,
  type FusionSetup,
} from '@arcadia-eternity/expedition'
import { useGameDataStore } from '@/stores/gameData'
import { buildStatSteps, statList } from '@/utils/teamBuildComparison'
import ExpeditionSelection from './ExpeditionSelection.vue'
import { modifierTitle, skillName, skillUpgrades, stats } from './labels'

type Road = ReturnType<typeof roadWindow>
const props = defineProps<{
  content: ExpeditionContent
  current: Journey
  road: Road
  doubles?: boolean
  initialMember?: string
  initialMove?: string
}>()
type RoadAction = Parameters<Road['actions']['execute']>[0]
const emit = defineEmits<{ act: [action: RoadAction]; close: [] }>()
const data = useGameDataStore()
const run = computed(() => props.current.run)
const relics = computed(() => props.content.rewards.modifierViews(run.value).filter(m => m.group === 'relic'))
const opening = computed(() => openingMember(run.value))
const inspected = ref(props.initialMember ?? opening.value?.id ?? run.value.lead)
const team = computed(() => expeditionTeam(props.content, run.value))
const original = computed(() => run.value.team.find(m => m.id === inspected.value) ?? run.value.team[0])
const fusions = computed(() => fusionOptions(props.content, props.current).filter(o => o.pair.includes(original.value)))
const active = computed(() => fusions.value.find(o => o.active))
const joined = computed(() => team.value.find(m => m.species === active.value?.rule.species))
// The form shares its first partner's ID. Only the originals can learn or reorder their own moves.
const individual = ref(false)
const form = computed(() => (individual.value || props.initialMove ? undefined : joined.value))
const member = computed(() => form.value ?? original.value)
const editing = ref<string>()
const fusion = computed(() => fusions.value.find(o => o.rule.species === editing.value))
const items = ref(false)
const ivs = computed(() => effectiveIvs(member.value))
const values = computed(() => buildStatSteps({ ...member.value, ivs: ivs.value }, data))
const natureEffects = computed(() => {
  const multipliers = data.getNature(member.value.nature)?.multipliers
  return statList.map(stat => {
    const percent = Math.round(((multipliers?.[stat] ?? 1) - 1) * 10000) / 100
    return { stat, percent, tone: percent > 0 ? 'boost' : percent < 0 ? 'penalty' : undefined }
  })
})
const moves = computed(() => (form.value ? [] : learnable(props.content, props.current, member.value)))
const trials = computed(() =>
  form.value ? [] : skillTrials(props.content, props.current.profile, member.value, props.current.run, skillName),
)
const occupied = computed(() => slots(props.content.index, member.value.skills))
const options = computed(() =>
  moves.value.flatMap(move => {
    const choices = props.road.moveOptions(member.value, move)
    return choices.equip || choices.replace.length ? [{ move, ...choices }] : []
  }),
)
const hint = computed(() => !form.value && props.content.companions.hint(member.value))
const item = props.content.rewards.item
const gemMoves = computed(() => [...new Set(Object.values(member.value.gems).flat())])
const sorting = ref(false)
const picked = ref<{ index: number; move: string }>()
function selectMember(id: string, source = false) {
  inspected.value = id
  individual.value = source
  sorting.value = false
  picked.value = undefined
}
function applyFusion(setup: FusionSetup) {
  editing.value = undefined
  selectMember(setup.members[0])
  emit('act', props.road.fusion(setup))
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
    <ExpeditionBag :run="run" :member="member" :doubles="doubles" locked>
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
  <ExpeditionBag
    v-else
    :run="run"
    :team="team"
    :member="member"
    :selected="joined?.id"
    :fusion="form ? active : undefined"
    :doubles="doubles"
    @select="selectMember"
  >
    <template #profile>
      <div v-if="active && joined" class="forms" role="group" aria-label="合体与队员">
        <button type="button" :aria-pressed="!!form" @click="selectMember(joined.id)">{{ joined.name }}</button>
        <button
          v-for="source in active.pair"
          :key="source.id"
          type="button"
          :aria-pressed="!form && member.id === source.id"
          @click="selectMember(source.id, true)"
        >
          {{ source.name }}
        </button>
      </div>
      <PartyPosition
        v-if="!form"
        :position="run.team.indexOf(member)"
        :size="run.team.length"
        :names="team.length < run.team.length ? run.team.map(m => m.name) : undefined"
        @move="emit('act', road.reorder(member.id, $event))"
      />
    </template>
    <nav aria-label="精灵资料">
      <button v-for="option in fusions" :key="option.rule.species" type="button" @click="editing = option.rule.species">
        {{ option.active ? option.rule.name + ' · 配招与解体' : '合体为' + option.rule.name }}
      </button>
      <button :aria-pressed="!items" @click="items = false">能力</button>
      <button :aria-pressed="items" @click="showItems">宝石与遗物</button>
    </nav>
    <template v-if="!items">
      <p v-if="hint">{{ hint }}</p>
      <section v-if="trials.length" aria-label="隐藏技能学习方式">
        <h4>隐藏技能</h4>
        <details v-for="trial in trials" :key="trial.skill">
          <summary>
            <strong>{{ skillName(trial.skill) }}</strong><small v-if="trial.forms && content.world">
              · {{ trial.forms.map(content.world.name).join('、') }}专属</small
            >
            · {{ trial.hint }}<span v-if="trial.acquisition">；或{{ trial.acquisition }}</span>
            <span v-if="trial.candyPrice">；或组队时用 {{ trial.candyPrice }} 颗糖果解锁</span>
          </summary>
          <ExpeditionSkill :content="content" :member="member" :move="trial.skill" />
        </details>
      </section>
      <HiddenLearning v-else-if="!form" :content="content" :profile="current.profile" :species="member.species" />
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
            <td v-for="stat in statList" :key="stat">{{ ivs[stat] }}</td>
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
        <button v-if="!form && occupied.normal > 1" type="button" :aria-pressed="sorting" @click="toggleSorting">
          {{ sorting ? '完成' : '调整顺序' }}
        </button>
        <small v-if="sorting">{{ picked ? '选择要互换的技能' : '选择两个技能互换位置' }}</small>
      </h4>
      <BagSlots v-if="form" :member="member" :content="content" />
      <BagSlots
        v-else-if="sorting"
        :member="member"
        :content="content"
        :selected="picked?.index"
        :active="(move, climax) => !!move && !climax"
        @pick="swap"
      />
      <BagMoves v-else :key="member.id" :content="content" :member="member" :options="options" @equip="equip" />
    </template>
    <template v-else>
      <p v-if="!gemMoves.length && !Object.keys(member.partnerGems ?? {}).length && !relics.length">暂无宝石与遗物</p>
      <template v-if="gemMoves.length">
        <h4>招式宝石</h4>
        <div v-for="s in gemMoves" :key="s" class="traits">
          <strong>{{ member.skills.includes(s) ? '' : '未装备 · ' }}{{ skillName(s) }}</strong>
          <span v-for="key in skillUpgrades(member, s)" :key="key">
            <ItemIcon :icon="rewardIcon(key, item(key).gem?.family)" />
            {{ item(key).title }} · {{ item(key).detail }}
          </span>
        </div>
      </template>
      <template v-if="member.partnerGems && Object.keys(member.partnerGems).length">
        <h4>精灵宝石</h4>
        <div class="traits">
          <span v-for="(count, key) in member.partnerGems" :key="key">
            <ItemIcon :icon="rewardIcon('partner.' + key)" />
            <strong>{{ item('partner.' + key).title }} × {{ count }}</strong>
            {{ item('partner.' + key).partnerGem?.describe(member, count) }}
          </span>
        </div>
      </template>
      <section v-if="relics.length" class="team-relics" aria-label="队伍遗物">
        <h4>队伍遗物</h4>
        <div class="traits">
          <span v-for="relic in relics" :key="relic.id">
            <ItemIcon :icon="rewardIcon(relic.icon)" />
            <strong>{{ modifierTitle(relic) }}</strong>
            {{ relic.detail }}
          </span>
        </div>
      </section>
    </template>
    <FusionLoadout
      v-if="fusion"
      :content="content"
      :options="fusion"
      @close="editing = undefined"
      @apply="applyFusion"
    />
  </ExpeditionBag>
</template>
<style scoped>
nav {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.forms {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  width: min(100%, 16rem);
  gap: 0.35rem;
}
.forms,
.forms + select {
  grid-column: 1 / -1;
  justify-self: center;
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
.traits,
h4 {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
h4 {
  margin: 1em 0 0.5em;
  font-size: 1.12em;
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
.boost {
  color: #70efac;
}
.penalty {
  color: #ff9292;
}
thead,
tbody tr:last-child {
  color: #9eedff;
}
tr th:first-child {
  width: 4.6em;
}
p {
  color: #c1d6e7;
  margin-top: 0.6em;
}
@media (width < 730px) {
  table {
    font-size: clamp(0.75rem, 3.6vw, 1rem);
  }
}
</style>

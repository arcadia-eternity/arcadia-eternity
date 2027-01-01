<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { effectiveElements } from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import RosterFilters from './RosterFilters.vue'
import { useRosterIcons } from './useRosterIcons'
import { useExpeditionSearch } from './useExpeditionSearch'
import StoryDialog from './StoryDialog.vue'
import PartyPosition from './PartyPosition.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import { battleTooltipPortalKey } from '@/symbol/battleTooltip'
import HiddenLearning from './HiddenLearning.vue'
import GameSettings from '@/components/battle/GameSettings.vue'
import { computed, provide, nextTick, ref, watch } from 'vue'

import {
  starterOptions,
  starterRibbons,
  meetsMoveLevel,
  climaxLevel,
  previewStarterGender,
  fits,
  slots,
  initialFamilies,
  createDiscount,
  createHiddenUnlock,
  createHatchery,
  eggFocus,
  type EggFocus,
  friendshipPerCandy,
  departureCost,
  type ExpeditionContent,
  type Profile,
  type Starter,
} from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import PartnerArt from './PartnerArt.vue'
import { gameplayName } from '@/i18n/environment'
import GenderIcon from '@/components/GenderIcon.vue'
import { genderNames } from '@/utils/genderLabels'
import { candySources, ribbonLabel, skillName, stats } from './labels'
import ClearRibbon from './ClearRibbon.vue'
import { ArrowLeft, Check, InfoFilled, Search } from '@element-plus/icons-vue'

const props = defineProps<{ content: ExpeditionContent; profile: Profile; previous?: string[]; busy: boolean }>()
const emit = defineEmits<{ back: []; depart: [team: Starter[], seed: string, story?: string]; profile: [p: Profile] }>()
const data = useGameDataStore()
const { content } = props
const world = content.world!
const seed = nanoid()
const budget = world.spec.budget
const choosingStory = ref(false)
const story = ref('')
const selectedStory = computed(() => world.spec.stories.find(s => s.id === story.value))
const query = useExpeditionSearch()
const element = ref('')
const fee = ref('')
const capturedOnly = ref(false)
const unearnedOnly = ref(false)
const ribbons = computed(() => starterRibbons(props.profile))
const available = computed(() => Object.keys(props.profile.collection).filter(id => !content.family(id).archived))
const hasCaptures = computed(() => available.value.some(id => props.profile.collection[id].captured > 0))
const grid = ref<HTMLElement>()
const details = ref<HTMLElement>()
provide(battleTooltipPortalKey, { container: ref(null), scale: ref(1), toggleOnTap: true })
const preview = ref('')
const pinned = ref('')
const pendingUnlock = ref('')
const detailPanel = ref<HTMLElement>()
async function inspectMove(id: string) {
  preview.value = ''
  pinned.value = pinned.value === id ? '' : id
  await nextTick()
  detailPanel.value?.scrollIntoView({ block: 'nearest' })
}
function natureLabel(id: string) {
  const nature = data.getNature(id)
  const name = gameplayName('nature', id, nature?.name)
  if (!nature) return name
  const changes = Object.entries(nature.multipliers)
    .filter(([, value]) => value !== 1)
    .sort(([, a], [, b]) => b - a)
    .map(([stat, value]) => stats[stat] + (value > 1 ? '↑' : '↓'))
  return name + '（' + (changes.join(' ') || '无加减') + '）'
}
const team = ref<string[]>([])
const cost = computed(() => team.value.reduce((sum, key) => sum + departureCost(content, props.profile, key), 0))
const remaining = computed(() => budget - cost.value)
const current = ref(available.value[0])
const family = computed(() => content.family(current.value))
const entry = computed(() => props.profile.collection[current.value])
const selected = computed(() => starterOptions(content, props.profile, current.value))
const species = computed(() => content.index.getSpecies(selected.value.species))
const hint = computed(() =>
  content.companions.hint({ species: selected.value.species, ability: species.value.ability[0] }),
)
const reduction = createDiscount(content)
const unlock = createHiddenUnlock(content)
const { exchange } = createHatchery(content)
const focus = ref<EggFocus | ''>('')
const exchangeArgs = computed(() => (focus.value ? [current.value, focus.value] : [current.value]))
const discount = computed(() => family.value.discounts[entry.value.discounts])
const joined = computed(() => team.value.includes(current.value))
const names = new Map<string, string[]>()
for (const s of content.index.species) {
  const id = content.forSpecies(s.id)?.id
  if (!id || !available.value.includes(id)) continue
  const terms = names.get(id) ?? [id]
  terms.push(world.name(s.id), String(s.num))
  names.set(id, terms)
}
const compact = computed(() => available.value.length <= 6)
const roster = computed(() =>
  available.value.map(id => {
    const s = content.index.getSpecies(content.family(id).starter)
    return { id, s, name: world.name(s.id), price: departureCost(content, props.profile, id) }
  }),
)
const elements = computed(() => roster.value.flatMap(o => effectiveElements(o.s, data.rules?.mechanics?.dualElements)))
const prices = computed(() => roster.value.map(o => o.price))
watch(prices, values => {
  if (fee.value && fee.value !== 'available' && !values.includes(Number(fee.value))) fee.value = ''
})
const results = computed(() =>
  roster.value.filter(o => {
    if (unearnedOnly.value && ribbons.value.has(o.id)) return false
    if (capturedOnly.value && !props.profile.collection[o.id].captured) return false
    if (element.value && !effectiveElements(o.s, data.rules?.mechanics?.dualElements).includes(element.value))
      return false
    if (
      fee.value === 'available'
        ? team.value.includes(o.id) || o.price > remaining.value || team.value.length >= 6
        : fee.value && Number(fee.value) !== o.price
    )
      return false
    return !query.value || names.get(o.id)?.some(n => n.toLowerCase().includes(query.value.toLowerCase()))
  }),
)
watch([query, element, fee, capturedOnly, unearnedOnly], () => {
  if (grid.value) grid.value.scrollTop = 0
  if (unearnedOnly.value && results.value.length && !results.value.some(o => o.id === current.value)) {
    prepareChoice(results.value[0].id)
    current.value = results.value[0].id
  }
})
watch(current, () => {
  focus.value = ''
  pendingUnlock.value = pinned.value = preview.value = ''
  if (details.value) details.value.scrollTop = 0
})
function clearFilters() {
  query.value = ''
  element.value = ''
  fee.value = ''
  capturedOnly.value = false
  unearnedOnly.value = false
}

const { vRosterIcon, showIcon } = useRosterIcons('160px')

// Only hydrate the move selection of a starter once it is inspected or joins the party.
const choices = ref<Record<string, Starter>>({})
const collapsed = ref(false)
function prepareChoice(key: string) {
  choices.value[key] ??= starterOptions(content, props.profile, key).choice
}
function select(key: string) {
  collapsed.value = false
  prepareChoice(key)
  current.value = key
}
select(current.value)

function availableTeam(ids: readonly string[]) {
  return [...new Set(ids)].filter(id => available.value.includes(id)).slice(0, 6)
}
const previousTeam = computed(() => availableTeam(props.previous ?? []))
function selectTeam() {
  const ids = previousTeam.value.length ? previousTeam.value : availableTeam(initialFamilies)
  if (!ids.length) return
  for (const id of ids) prepareChoice(id)
  team.value = [...ids]
  select(ids[0])
}

const choice = computed(() => choices.value[current.value])
function starterGender(id: string, position: number) {
  const ratio = content.index.getSpecies(content.family(id).starter).genderRatio
  return choices.value[id].gender ?? previewStarterGender(ratio, seed, position)
}
const teamGenders = computed(() => team.value.map(starterGender))
const currentGender = computed(() =>
  joined.value ? teamGenders.value[team.value.indexOf(current.value)] : starterGender(current.value, team.value.length),
)
function hasOpeningMove(id: string) {
  return choices.value[id].skills.some(k => meetsMoveLevel(content.index, world.spec.startLevel, k))
}
const occupied = computed(() => slots(content.index, choice.value.skills))
const replacements = computed(() => {
  if (joined.value || !hasOpeningMove(current.value)) return []
  return team.value.filter(id => remaining.value + departureCost(content, props.profile, id) >= selected.value.cost)
})
function swap(key: string) {
  if (replacements.value.includes(key)) team.value.splice(team.value.indexOf(key), 1, current.value)
}
function toggle() {
  if (joined.value) team.value = team.value.filter(key => key !== current.value)
  else team.value.push(current.value)
}
function reorder(position: number) {
  const next = team.value.filter(id => id !== current.value)
  next.splice(position, 0, current.value)
  team.value = next
}
function move(key: string) {
  const moves = choice.value.skills
  if (moves.includes(key)) choice.value.skills = moves.filter(s => s !== key)
  else if (fits(content.index, [...moves, key])) moves.push(key)
}
function launch() {
  emit(
    'depart',
    team.value.map(id => choices.value[id]),
    seed,
    story.value || undefined,
  )
}
</script>
<template>
  <section class="formation seer-scroll" :class="{ collapsed }">
    <header>
      <button class="seer-btn seer-btn--clear" :disabled="busy" @click="emit('back')"><ArrowLeft />返回</button>
      <h2 class="seer-art">出发队伍</h2>
      <button class="quick-team seer-btn seer-btn--reflect" :disabled="busy" @click="selectTeam">
        {{ previousTeam.length ? '沿用上次队伍' : '选择三主宠' }}
      </button>
      <button
        class="story seer-btn seer-btn--reflect seer-btn--gold"
        aria-haspopup="dialog"
        :disabled="busy"
        @click="choosingStory = true"
      >
        {{ selectedStory ? '终章 · ' + world.name(selectedStory.final.species) : '随机剧本' }}
      </button>
      <strong :class="{ 'over-budget': cost > budget }" aria-live="polite">费用 {{ cost }} / {{ budget }}</strong>
      <GameSettings />
    </header>
    <StoryDialog
      v-if="choosingStory"
      v-model="story"
      :content="content"
      :profile="profile"
      @close="choosingStory = false"
    />
    <div class="library seer-arena" :class="{ compact }">
      <div v-if="!compact || hasCaptures || ribbons.size" class="filters">
        <template v-if="!compact">
          <label
            ><Search /><input
              class="seer-input"
              v-model.trim="query"
              aria-label="搜索精灵"
              type="search"
              placeholder="名称或编号"
          /></label>
          <RosterFilters v-model:element="element" v-model:fee="fee" :elements="elements" :prices="prices">
            <option value="available">可加入</option>
          </RosterFilters>
        </template>
        <div v-if="hasCaptures || ribbons.size" class="toggles">
          <button
            class="seer-tab"
            v-if="hasCaptures"
            :aria-pressed="capturedOnly"
            @click="capturedOnly = !capturedOnly"
          >
            已捕捉
          </button>
          <button
            class="seer-tab"
            v-if="ribbons.size"
            :aria-pressed="unearnedOnly"
            @click="unearnedOnly = !unearnedOnly"
          >
            未获章
          </button>
        </div>
      </div>
      <div v-if="!results.length" class="empty">
        <p>没有符合条件的伙伴</p>
        <SeerButton variant="reflect" @click="clearFilters">重置筛选</SeerButton>
      </div>
      <div v-else ref="grid" class="roster seer-scroll" role="group" aria-label="已收集精灵">
        <button
          v-for="o in results"
          :key="o.id"
          v-roster-icon
          class="seer-slot"
          :data-family="o.id"
          :aria-label="
            o.name +
            '，' +
            o.price +
            ' 费' +
            (team.includes(o.id) ? '，已入队' : '') +
            '，' +
            ribbonLabel(ribbons, o.id)
          "
          :aria-pressed="o.id === current"
          @click="select(o.id)"
        >
          <b>{{ o.price }}</b>
          <Check v-if="team.includes(o.id)" class="joined" />
          <PartnerArt v-if="compact" :species="o.s.id" /><PetIcon
            v-else-if="showIcon(o.id)"
            :species="data.getSpecies(o.s.id)"
            :id="o.s.num"
          />
          <ClearRibbon v-if="ribbons.has(o.id)" class="corner" />
          <span>{{ o.name }}</span>
        </button>
      </div>
    </div>
    <div class="inspector seer-window seer-window--metal">
      <button class="detail-toggle seer-tab" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        {{ selected.name }} <GenderIcon :gender="currentGender" /> · {{ selected.cost }} 费　{{
          collapsed ? '展开详情 ▴' : '收起详情 ▾'
        }}
      </button>
      <div ref="details" class="details seer-scroll">
        <div class="scanner">
          <div class="seer-radar" aria-hidden="true"></div>
          <PartnerArt :species="selected.species" />
        </div>
        <div class="name">
          <ElementIcon
            v-for="kind in effectiveElements(species, data.rules?.mechanics?.dualElements)"
            :key="kind"
            :element="kind"
            :size="25"
          />
          <h3>{{ selected.name }}</h3>
          <GenderIcon :gender="currentGender" />
          <SeerSelect v-if="selected.genders.length > 1" v-model="choice.gender" aria-label="性别">
            <option v-for="g in selected.genders" :key="g" :value="g">{{ genderNames[g] }}</option>
          </SeerSelect>
          <strong>{{ selected.cost }} 费</strong>
          <small v-if="ribbons.has(current)" class="clear-count"
            ><ClearRibbon />{{ ribbonLabel(ribbons, current) }}</small
          >
        </div>
        <label class="nature"
          >性格<SeerSelect v-model="choice.nature" aria-label="性格">
            <option v-for="n in selected.natures" :key="n" :value="n">
              {{ natureLabel(n) }}
            </option>
          </SeerSelect></label
        >
        <small v-if="hint" class="companion">{{ hint }}</small>
        <dl class="exp-ivs" aria-label="个体值">
          <div v-for="(value, stat) in entry.best" :key="stat">
            <dt>{{ stats[stat] }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
        <div class="loadout-count">
          <span
            >普通 {{ occupied.normal }}/{{ occupied.normalMax }} · 必杀 {{ occupied.climax }}/{{
              occupied.climaxMax
            }}</span
          >
        </div>
        <div class="moves">
          <div
            v-for="s in selected.moves"
            :key="s"
            class="move-choice"
            @pointermove="!pinned && $event.pointerType === 'mouse' && (preview = s)"
          >
            <button
              class="seer-tab"
              :aria-pressed="choice.skills.includes(s)"
              :disabled="!choice.skills.includes(s) && !fits(content.index, [...choice.skills, s])"
              @click="move(s)"
            >
              <Check v-if="choice.skills.includes(s)" />{{ skillName(s) }}
              <small v-if="!meetsMoveLevel(content.index, world.spec.startLevel, s)">{{ climaxLevel }} 级习得</small>
            </button>
            <button
              class="move-info seer-tab"
              :aria-label="skillName(s) + '详情'"
              :aria-expanded="(pinned || preview) === s"
              @click="inspectMove(s)"
            >
              <InfoFilled />
            </button>
          </div>
        </div>
        <div v-if="pinned || preview" ref="detailPanel" class="move-detail seer-inset" :key="pinned || preview">
          <ExpeditionSkill :content="content" :move="pinned || preview" />
        </div>
        <div class="candy">
          <span
            >糖果 × {{ entry.candy }} · 亲密度 {{ (entry.friendship ?? 0) % friendshipPerCandy }}/{{
              friendshipPerCandy
            }}</span
          >
          <button
            class="seer-tab"
            v-if="discount"
            :disabled="busy || !reduction.canExecute(profile, [current])"
            @click="emit('profile', reduction.execute(profile, [current]))"
          >
            降费 −{{ discount.price }}
          </button>
          <div v-if="family.egg" class="egg-exchange">
            <label
              >培养倾向
              <SeerSelect v-model="focus" aria-label="培养倾向" :disabled="busy">
                <option value="">随机</option>
                <option v-for="stat in eggFocus.options" :key="stat" :value="stat">{{ stats[stat] }}↑</option>
              </SeerSelect>
            </label>
            <button
              class="seer-tab"
              :disabled="busy || !exchange.canExecute(profile, exchangeArgs)"
              @click="emit('profile', exchange.execute(profile, exchangeArgs))"
            >
              兑蛋 −{{ family.egg.candy }}
            </button>
          </div>
          <small>{{ candySources }}</small>
        </div>
        <HiddenLearning :key="current" :content="content" :profile="profile" :species="family.starter">
          <template #default="{ skill, price }">
            <button
              class="unlock-toggle seer-tab"
              :aria-expanded="pendingUnlock === skill"
              :aria-label="skillName(skill) + ' · ' + price + ' 颗糖果解锁'"
              @click="pendingUnlock = pendingUnlock === skill ? '' : skill"
            >
              {{ pendingUnlock === skill ? '收起' : '糖果解锁 · ' + price + ' 颗' }}
            </button>
            <div v-if="pendingUnlock === skill" class="unlock seer-inset seer-scan">
              <ExpeditionSkill :content="content" :move="skill" />
              <SeerButton
                variant="reflect"
                tone="gold"
                :disabled="busy || !unlock.canExecute(profile, [current, skill])"
                @click="emit('profile', unlock.execute(profile, [current, skill]))"
              >
                {{ entry.candy < price ? '还差 ' + (price - entry.candy) + ' 颗糖果' : '确认解锁 · 糖果 −' + price }}
              </SeerButton>
            </div>
          </template>
        </HiddenLearning>
      </div>
      <div class="actions">
        <SeerSelect v-if="replacements.length" aria-label="替换队员" model-value="" @update:model-value="swap">
          <option value="" disabled>替换队员</option>
          <option v-for="id in replacements" :key="id" :value="id">{{ choices[id].name }}</option>
        </SeerSelect>
        <PartyPosition v-if="joined" :position="team.indexOf(current)" :size="team.length" @move="reorder" />
        <button
          class="seer-btn"
          :class="joined ? 'seer-btn--danger' : 'seer-btn--hero'"
          :disabled="!joined && (selected.cost > remaining || team.length >= 6 || !hasOpeningMove(current))"
          @click="toggle"
        >
          {{
            joined
              ? '移出队伍'
              : team.length >= 6
                ? '队伍已满'
                : selected.cost > remaining
                  ? '费用不足'
                  : !hasOpeningMove(current)
                    ? '请选择技能'
                    : '加入队伍'
          }}
        </button>
      </div>
    </div>
    <footer class="seer-command-deck">
      <div class="slots" aria-label="出发阵容">
        <template v-for="(id, i) in team" :key="id">
          <button
            class="seer-slot"
            :aria-pressed="current === id"
            :aria-label="(i === 0 ? '首发 ' : '') + choices[id].name"
            :aria-description="genderNames[teamGenders[i]]"
            @click="select(id)"
          >
            <PetIcon
              :species="data.getSpecies(content.family(id).starter)"
              :id="content.index.getSpecies(content.family(id).starter).num"
            />
            <GenderIcon class="gender" :gender="teamGenders[i]" aria-hidden="true" />
            <small v-if="!hasOpeningMove(id)" class="warning">缺技能</small><small v-else-if="i === 0">首发</small>
          </button>
        </template>
        <span v-for="n in 6 - team.length" :key="n" aria-hidden="true"></span>
      </div>
      <SeerButton
        variant="reflect"
        tone="gold"
        class="launch"
        :disabled="busy || !team.length || cost > budget || team.some(id => !hasOpeningMove(id))"
        @click="launch"
      >
        出发
      </SeerButton>
    </footer>
  </section>
</template>
<style scoped src="./formation.css"></style>
<style scoped>
.loadout-count,
.companion {
  grid-column: 1/-1;
}
.loadout-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  font-size: 0.88em;
  flex-wrap: wrap;
}
</style>

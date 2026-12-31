<script setup lang="ts">
import { effectiveElements } from '@arcadia-eternity/const'
import { useExpeditionSearch } from './useExpeditionSearch'
import { computed, nextTick, onBeforeUnmount, ref, shallowReactive, watch, type ObjectDirective } from 'vue'
import {
  collectionGuide,
  friendshipPerCandy,
  departureCost,
  starterRibbons,
  type Profile,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { Lock, Check, Search } from '@element-plus/icons-vue'
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { gameplayName } from '@/i18n/environment'
import { candySources, ribbonLabel, skillName, stats } from './labels'
import ClearRibbon from './ClearRibbon.vue'
import ExpeditionTraits from './ExpeditionTraits.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import PartnerArt from './PartnerArt.vue'
const props = defineProps<{ content: ExpeditionContent; profile: Profile }>()
const data = useGameDataStore()
const world = props.content.world!
const guide = computed(() => collectionGuide(props.content, props.profile, skillName))
const ribbons = computed(() => starterRibbons(props.profile))
const earned = computed(() => guide.value.filter(g => ribbons.value.has(g.family)).length)
const byFamily = computed(() => new Map(guide.value.map(g => [g.family, g])))
const query = useExpeditionSearch()
const filter = ref('all')
const element = ref('')
const fee = ref('')
const roster = ref<HTMLElement>()
const sheet = ref<HTMLElement>()
const collapsed = ref(false)
function cost(key: string) {
  return props.profile.collection[key]
    ? departureCost(props.content, props.profile, key)
    : props.content.family(key).cost
}
const prices = computed(() => [...new Set(guide.value.map(g => cost(g.family)))].sort((a, b) => a - b))
const elements = computed(() => [
  ...new Set(
    guide.value.flatMap(g =>
      g.forms.flatMap(id => effectiveElements(props.content.index.getSpecies(id), data.rules?.mechanics?.dualElements)),
    ),
  ),
])
const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  return guide.value.flatMap(g => {
    const owned = !!props.profile.collection[g.family]
    const price = cost(g.family)
    if (
      (fee.value && price !== Number(fee.value)) ||
      (filter.value === 'gate' && !g.gate) ||
      (filter.value === 'owned' && !owned) ||
      (filter.value === 'earned' && !ribbons.value.has(g.family)) ||
      (filter.value === 'unearned' && (!owned || ribbons.value.has(g.family))) ||
      (filter.value === 'missing' && owned)
    )
      return []
    const id = g.forms.find(k => {
      const candidate = props.content.index.getSpecies(k)
      return (
        (!element.value || effectiveElements(candidate, data.rules?.mechanics?.dualElements).includes(element.value)) &&
        (world.name(k).toLowerCase().includes(term) || String(candidate.num).includes(term))
      )
    })
    return id ? [{ family: g.family, id, owned, price }] : []
  })
})
const chosen = ref(guide.value[0].family)
const form = ref(guide.value[0].forms[0])
const active = computed(() => byFamily.value.get(chosen.value)!)
const entry = computed(() => props.profile.collection[chosen.value])
const parentGate = ref('')
const returnButton = ref<HTMLButtonElement>()
const missingList = ref<HTMLElement>()
let gatePosition = 0
const hiddenMoves = computed(() =>
  active.value.moves.filter(
    move => form.value === active.value.forms[0] || !move.forms || move.forms.includes(form.value),
  ),
)
const companionHint = computed(() =>
  props.content.companions.hint({ species: form.value, ability: species.value.ability[0] }),
)
const species = computed(() => props.content.index.getSpecies(form.value))
const family = computed(() => props.content.family(chosen.value))
const growth = new Map(world.spec.growth.map(edge => [edge.to, edge.level]))
const stages = computed(() =>
  active.value.forms.map(id => {
    const chip = props.content.rewards.findItem('chip.' + id)?.chip
    return { id, level: chip?.level ?? growth.get(id), chip }
  }),
)
const restoreChip = computed(() => {
  const chip = stages.value[0].chip
  return chip?.from.includes(form.value) ? chip : undefined
})
const nextDiscount = computed(() => family.value.discounts[entry.value?.discounts ?? 0])
const learned = computed(() =>
  species.value.learnable_skills.filter(move => !move.hidden).sort((a, b) => a.level - b.level),
)
const inspected = ref('')
watch([chosen, form], () => {
  inspected.value = ''
})
function inspect(id: string) {
  inspected.value = inspected.value === id ? '' : id
}
function openFamily(key: string, id: string) {
  collapsed.value = false
  select(key, id)
}
function select(key: string, id = byFamily.value.get(key)!.forms[0]) {
  parentGate.value = ''
  chosen.value = key
  form.value = id
  if (sheet.value) sheet.value.scrollTop = 0
}
async function follow(key: string) {
  gatePosition = sheet.value?.scrollTop ?? 0
  const previous = chosen.value
  select(key)
  parentGate.value = previous
  await nextTick()
  returnButton.value?.focus({ preventScroll: true })
}
async function back() {
  const row = active.value.family
  select(parentGate.value)
  await nextTick()
  if (sheet.value) sheet.value.scrollTop = gatePosition
  missingList.value?.querySelector<HTMLButtonElement>('[data-missing="' + row + '"]')?.focus()
}
watch([query, filter, element, fee], () => {
  if (roster.value) roster.value.scrollTop = 0
  parentGate.value = ''
  const first = matches.value[0]
  if (first) select(first.family, first.id)
})
function clear() {
  query.value = ''
  filter.value = 'all'
  element.value = ''
  fee.value = ''
}
// Only mount leased portraits within a row of the visible collection.
const visible = shallowReactive(new Set<string>())
const observer =
  typeof IntersectionObserver === 'undefined'
    ? undefined
    : new IntersectionObserver(
        entries => {
          for (const e of entries) {
            if (!e.target.isConnected) continue
            const id = (e.target as HTMLElement).dataset.family!
            if (e.isIntersecting) visible.add(id)
            else visible.delete(id)
          }
        },
        { rootMargin: '110px' },
      )
const vIcon: ObjectDirective<HTMLElement> = {
  mounted(el) {
    observer?.observe(el)
  },
  beforeUnmount(el) {
    observer?.unobserve(el)
    visible.delete(el.dataset.family!)
  },
}
onBeforeUnmount(() => observer?.disconnect())
</script>
<template>
  <div class="book-spread book-guide" :class="{ collapsed: collapsed || !matches.length }">
    <div class="book-index">
      <div class="book-filters">
        <label
          ><Search /><input v-model="query" type="search" placeholder="名称或编号" aria-label="搜索精灵形态"
        /></label>
        <select v-model="filter" aria-label="收集状态">
          <option value="all">全部</option>
          <option value="owned">已获得</option>
          <option value="missing">未获得</option>
          <option value="earned">已获章</option>
          <option value="unearned">未获章</option>
          <option value="gate">终章首领</option>
        </select>
        <select v-model="element" aria-label="属性">
          <option value="">全部属性</option>
          <option v-for="type in elements" :key="type" :value="type">
            {{ gameplayName('element', type, data.getElement(type)?.name) }}
          </option>
        </select>
        <select v-model="fee" aria-label="费用">
          <option value="">全部费用</option>
          <option v-for="price in prices" :key="price" :value="String(price)">{{ price }} 费</option>
        </select>
      </div>
      <div class="book-count">
        <strong>已收集 {{ guide.filter(g => profile.collection[g.family]).length }} / {{ guide.length }}</strong>
        <strong class="ribbon-total"><ClearRibbon />通关 {{ earned }} / {{ guide.length }}</strong>
        <span v-if="query || element || fee || filter !== 'all'">{{ matches.length }} 条</span>
      </div>
      <div v-if="!matches.length" class="book-empty">
        <p>未找到精灵</p>
        <button @click="clear">重置筛选</button>
      </div>
      <div v-else ref="roster" role="group" aria-label="精灵家族" class="book-grid">
        <button
          v-for="row in matches"
          :key="row.family"
          v-icon
          :data-family="row.family"
          :aria-pressed="chosen === row.family"
          :aria-label="
            world.name(row.id) +
            '，' +
            row.price +
            ' 费' +
            (row.owned ? '，已获得，' + ribbonLabel(ribbons, row.family) : '，未获得')
          "
          @click="openFamily(row.family, row.id)"
        >
          <PetIcon
            v-if="!observer || visible.has(row.family)"
            aria-hidden="true"
            :species="data.getSpecies(row.id)"
            :id="data.getSpecies(row.id)?.num"
          />
          <b class="book-cost">{{ row.price }}</b><Check v-if="row.owned" class="book-owned" /><Lock v-else />
          <ClearRibbon v-if="ribbons.has(row.family)" class="corner" />
          <span>{{ world.name(row.id) }}</span>
        </button>
      </div>
    </div>
    <button v-if="matches.length" class="book-toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
      {{ world.name(form) }} · {{ cost(chosen) }} 费　{{ collapsed ? '展开详情 ▴' : '收起详情 ▾' }}
    </button>
    <article v-if="matches.length" ref="sheet" class="book-sheet">
      <button v-if="parentGate" ref="returnButton" @click="back">
        返回{{ world.name(content.family(parentGate).starter) }}条件
      </button>
      <div class="book-portrait">
        <PartnerArt :species="form" />
        <div>
          <small>№ {{ species.num }} · {{ entry ? '已获得' : '未获得' }}</small>
          <h2>
            <ElementIcon
              v-for="kind in effectiveElements(species, data.rules?.mechanics?.dualElements)"
              :key="kind"
              :element="kind"
              aria-hidden="true"
            />{{ world.name(form) }}
          </h2>
          <p v-if="entry?.origin">首次获得 · {{ entry.origin }}</p>
          <p v-if="ribbons.has(chosen)" class="ribbon-total"><ClearRibbon />{{ ribbonLabel(ribbons, chosen) }}</p>
          <p v-if="entry">
            捕捉 {{ entry.captured }} · 孵化 {{ entry.hatched }} · 糖果 {{ entry.candy }} · 亲密度
            {{ (entry.friendship ?? 0) % friendshipPerCandy }}/{{ friendshipPerCandy }}
          </p>
        </div>
      </div>
      <div
        v-if="stages.length > 1"
        class="book-forms book-stages"
        :class="{ branched: content.branchForms(chosen) }"
        role="group"
        aria-label="家族形态"
      >
        <button
          v-for="{ id, level, chip } in stages"
          :key="id"
          :aria-pressed="form === id"
          :aria-label="world.name(id)"
          @click="form = id"
        >
          {{ world.name(id) }}
          <small v-if="id === family.starter">初始形态</small>
          <small v-else-if="level">Lv.{{ level }} {{ chip ? chip.stone + '之芯' : '自动进化' }}</small>
        </button>
      </div>
      <p v-if="restoreChip">
        Lv.{{ restoreChip.level }} 使用{{ restoreChip.stone }}之芯可恢复为{{ world.name(family.starter) }}
      </p>
      <p>
        出发费用 <strong>{{ cost(chosen) }} 费</strong
        ><span v-if="entry?.discounts">（原价 {{ family.cost }} 费）</span>
        <span v-if="nextDiscount"> · {{ nextDiscount.price }} 糖果可降至 {{ nextDiscount.cost }} 费</span>
      </p>
      <p>{{ candySources }}</p>
      <section v-if="active.gate && !entry">
        <h3>
          终章招募 <strong>{{ active.gate.owned }} / {{ active.gate.total }}</strong>
        </h3>
        <p>{{ active.gate.ready ? '已满足招募条件' : '尚缺以下家族' }}</p>
        <div v-if="active.gate.missing.length" ref="missingList" class="book-forms" role="group" aria-label="缺失家族">
          <button v-for="id in active.gate.missing" :key="id" :data-missing="id" @click="follow(id)">
            {{ world.name(content.family(id).starter) }}
          </button>
        </div>
      </section>
      <template v-if="profile.discoveries?.some(n => n.species === form)">
        <h3>阿卡迪亚异闻</h3>
        <p v-for="note in profile.discoveries.filter(n => n.species === form)" :key="note.source">{{ note.source }}</p>
      </template>
      <h3>获取途径</h3>
      <p>{{ active.sources.join('　/　') || '暂无获取途径' }}</p>
      <template v-if="entry"
        ><h3>最佳个体值</h3>
        <dl class="book-values">
          <div v-for="(value, key) in entry.best" :key="key">
            <dt>{{ stats[key] }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
      </template>
      <ExpeditionTraits :abilities="species.ability" :emblems="species.emblem" />
      <p v-if="companionHint">{{ companionHint }}</p>
      <h3>升级技能</h3>
      <p v-if="!learned.length">暂无升级技能</p>
      <div class="book-moves">
        <template v-for="move in learned" :key="move.skill_id + ':' + move.level">
          <button :aria-expanded="inspected === move.skill_id" @click="inspect(move.skill_id)">
            <small>Lv.{{ move.level }}</small
            >{{ skillName(move.skill_id) }}
          </button>
          <div v-if="inspected === move.skill_id" class="book-move-detail">
            <ExpeditionSkill :content="content" :move="move.skill_id" />
          </div>
        </template>
      </div>
      <h3>隐藏技能</h3>
      <p v-if="!hiddenMoves.length">暂无隐藏技能</p>
      <ul>
        <li v-for="move in hiddenMoves" :key="move.id">
          <button :aria-expanded="inspected === move.id" @click="inspect(move.id)">
            {{ skillName(move.id) }}<small v-if="move.forms">{{ move.forms.map(world.name).join('、') }}专属</small
            ><small v-if="move.unlocked">已解锁</small>
          </button>
          <ExpeditionSkill v-if="inspected === move.id" :content="content" :move="move.id" />
          <p v-if="move.hint">{{ move.hint }}</p>
          <p v-if="move.candyPrice && !move.unlocked">组建队伍时可用 {{ move.candyPrice }} 颗糖果解锁</p>
          <p v-for="condition in move.conditions" :key="condition">{{ condition }}</p>
        </li>
      </ul>
    </article>
  </div>
</template>
<style scoped>
.book-count {
  flex-wrap: wrap;
  row-gap: 2px;
}
.ribbon-total {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #ffdf84;
}
</style>

<script setup lang="ts">
import { useExpeditionSearch } from './useExpeditionSearch'
import { computed, ref, watch } from 'vue'
import { Present, MagicStick, Star, FirstAidKit, Operation, Ticket } from '@element-plus/icons-vue'
import {
  expeditionItemId,
  knownExpeditionItems,
  pulls,
  type ExpeditionContent,
  type Profile,
  type Rarity,
  type Run,
} from '@arcadia-eternity/expedition'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { rewardName } from './labels'

const props = defineProps<{ content: ExpeditionContent; profile: Profile; run?: Run | null; developerMode: boolean }>()
const data = useGameDataStore()
const groups = [
  { id: 'relic', icon: Present, title: '遗物' },
  { id: 'gem', icon: MagicStick, title: '招式宝石' },
  { id: 'partner', icon: Star, title: '精灵宝石' },
  { id: 'supply', icon: FirstAidKit, title: '补给' },
  { id: 'upgrade', icon: Operation, title: '强化道具' },
  { id: 'voucher', icon: Ticket, title: '抽券' },
] as const
type Group = (typeof groups)[number]['id']
interface Entry {
  id: string
  group: Group
  name: string
  detail?: string
  rarity?: Rarity
  family?: string
  source: string
}
const rarities = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', mythic: '神话' }
const gemFamilyDetails: Partial<Record<string, string>> = {
  substitute: '目标带有指定异常时，也满足原招的异常增威条件',
}
const entries = computed(() => {
  const catalog = props.content.rewards
  const rows: Entry[] = []
  for (const relic of catalog.relics) {
    const [name, ...detail] = (relic.label ?? rewardName(relic.id)).split(' · ')
    rows.push({
      id: relic.id,
      group: 'relic',
      source: relic.fixedOnly ? '特殊奖励' : '远征战利品',
      name,
      detail: detail.join(' · '),
      rarity: relic.rarity,
    })
  }
  for (const item of catalog.items) {
    if (item.category === 'relic' || expeditionItemId(item.id) !== item.id) continue
    const group = item.partnerGem
      ? 'partner'
      : item.gem
        ? 'gem'
        : ['training', 'experience', 'effort', 'chip', 'emblem', 'nature'].includes(item.category)
          ? 'upgrade'
          : 'supply'
    rows.push({
      id: item.id,
      group,
      source: item.counterOnly
        ? '商人专柜'
        : item.supplyPrice !== undefined
          ? '常备补给 · 胜场达到 ' + (item.supplyFrom ?? 1)
          : item.freeOnly
            ? '战利品'
            : '远征奖励',
      name: item.nature
        ? '性格药剂 · ' + gameplayName('nature', item.nature, data.getNature(item.nature)?.name)
        : (item.title ?? rewardName(item.id)),
      detail: item.detail,
      rarity: item.rarity,
      family: item.gem?.family,
    })
  }
  for (const [key, count] of Object.entries(pulls)) {
    rows.push({
      id: 'voucher.' + key,
      group: 'voucher',
      source: '首领战奖励',
      name: count === 1 ? '单抽券' : count + ' 连券',
    })
  }
  return rows
})
const known = computed(() => knownExpeditionItems(props.profile, props.run))
const unlocked = (id: string) => props.developerMode || known.value.has(id)
const cards = computed(() => {
  const grouped = new Map<string, Entry[]>()
  for (const entry of entries.value) {
    const key = entry.family ? 'gem-family.' + entry.family : entry.id
    const variants = grouped.get(key)
    if (variants) variants.push(entry)
    else grouped.set(key, [entry])
  }
  return [...grouped].map(([key, variants]) => {
    const first = variants[0]
    const isUnlocked = variants.some(entry => unlocked(entry.id))
    const name = first.family ? first.name.replace(/^定向|宝石$/g, '').split('·')[0] + '宝石' : first.name
    const detail = (first.family && gemFamilyDetails[first.family]) || first.detail
    const rarity = [...new Set(variants.flatMap(entry => (entry.rarity ? [rarities[entry.rarity]] : [])))].join(' · ')
    return { key, first, name, variants, isUnlocked, detail, rarity }
  })
})
const count = computed(() => cards.value.filter(card => card.isUnlocked).length)
const group = ref<Group>('relic')
const query = useExpeditionSearch()
const shown = computed(() => {
  const q = query.value.trim().toLocaleLowerCase()
  return cards.value.filter(
    card =>
      card.first.group === group.value &&
      (!q ||
        (card.isUnlocked &&
          [card.name, ...card.variants.map(entry => entry.name)].some(name => name.toLocaleLowerCase().includes(q)))),
  )
})

const picked = ref('')
const grid = ref<HTMLElement>()
watch([query, group], () => {
  picked.value = ''
  if (grid.value) grid.value.scrollTop = 0
})
const current = computed(() => shown.value.find(c => c.key === picked.value) || shown.value.find(c => c.isUnlocked))
const categoryTotal = computed(() => cards.value.filter(c => c.first.group === group.value))
</script>
<template>
  <section class="item-book seer-scroll">
    <div class="item-book-tools">
      <label class="seer-search"
        ><input class="seer-input" v-model="query" type="search" aria-label="搜索道具" placeholder="搜索道具"
      /></label>
      <div class="catalog-meter" aria-live="polite">
        已收集 <span>{{ count }} / {{ cards.length }}</span>
        <i class="seer-meter" :style="{ '--value': (100 * count) / cards.length + '%' }"></i>
      </div>
    </div>
    <div class="item-book-categories seer-scroll" role="group" aria-label="道具分类">
      <button
        v-for="category in groups"
        :key="category.id"
        class="seer-tab seer-side-tab"
        :aria-pressed="group === category.id"
        @click="group = category.id"
      >
        <component :is="category.icon" aria-hidden="true" />{{ category.title }}
      </button>
    </div>
    <section class="shelf seer-window seer-scan">
      <h2 class="seer-section-title">
        {{ groups.find(c => c.id === group)?.title }}
        <small>{{ categoryTotal.filter(c => c.isUnlocked).length }} / {{ categoryTotal.length }}</small>
      </h2>
      <ul v-if="shown.length" ref="grid" class="item-book-grid seer-scroll" aria-label="图鉴条目" tabindex="0">
        <li v-for="card in shown" :key="card.key" :class="{ locked: !card.isUnlocked }">
          <button
            v-if="card.isUnlocked"
            class="seer-slot seer-inventory-slot seer-rarity-frame"
            :class="card.first.rarity"
            :aria-pressed="card === current"
            @click="picked = card.key"
          >
            <ItemIcon :icon="rewardIcon(card.first.id, card.first.family)" />
            <div class="slot-description">
              <strong>{{ card.name }}</strong><small>{{ card.rarity }}</small>
              <p v-if="card.detail">{{ card.detail }}</p>
            </div>
          </button>
          <div v-else class="sealed seer-inventory-slot">
            <span class="seer-locked-item" aria-hidden="true"></span>
            <span class="slot-description">未解锁</span>
          </div>
        </li>
      </ul>
      <p v-else class="item-book-empty">没有匹配的道具</p>
    </section>
    <aside class="item-book-detail seer-display seer-scroll" aria-live="polite">
      <div class="exhibit">
        <div class="seer-radar seer-radar--segments" aria-hidden="true"></div>
        <ItemIcon v-if="current" :icon="rewardIcon(current.first.id, current.first.family)" />
        <span v-else class="seer-locked-item" aria-hidden="true"></span>
      </div>
      <div v-if="current" class="caption seer-rarity-frame" :class="current.first.rarity">
        <h2>{{ current.name }}</h2>
        <b>{{ current.rarity }}</b>
        <p v-if="current.detail">{{ current.detail }}</p>
        <h3>获取途径</h3>
        {{ current.first.source }}
      </div>
      <div class="caption" v-else>
        <h2>{{ query ? '未找到道具' : '等待收集' }}</h2>
        <p>{{ query ? '试试其他分类或名称' : '远征中获得道具后，在这里查看效果和获取途径。' }}</p>
      </div>
    </aside>
  </section>
</template>
<style scoped>
.item-book {
  display: grid;
  grid-template: auto minmax(0, 1fr) / auto minmax(0, 1fr) minmax(15em, 27%);
  min-height: 0;
  padding: clamp(10px, 2cqh, 22px) max(12px, 3cqw) max(12px, env(safe-area-inset-bottom));
  row-gap: 12px;
}
.item-book-tools,
.catalog-meter {
  display: flex;
  align-items: center;
  gap: 10px;
}
.item-book-tools {
  grid-column: 1/-1;
  justify-content: space-between;
}
.seer-search {
  width: min(47%, 22em);
}
.catalog-meter {
  color: #bbff68;
  font: 1.1em var(--seer-title);
}
.catalog-meter span {
  font: 1em var(--seer-number);
}
.catalog-meter i {
  width: 14cqw;
}
.item-book-categories {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  overflow: auto;
  padding-top: 1em;
}
.item-book-categories button {
  font: 1.05em var(--seer-title);
  justify-content: flex-start;
  min-height: 3em;
}
.item-book-categories svg {
  width: 1.25em;
  height: 1.25em;
}
.shelf {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  padding: 0.85em;
  min-height: 0;
  gap: 0.8em;
}
.shelf small {
  color: #c4ff64;
  font: 0.9em var(--seer-number);
}
.item-book-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(4.85em, 1fr));
  align-content: start;
  gap: 0.65em;
  overflow: auto;
  padding: 5px;
  list-style: none;
}
.item-book-grid .seer-inventory-slot {
  width: 100%;
  padding: 0;
}
.item-book-grid .item-art {
  width: 70%;
  height: 70%;
}
.sealed {
  --tint: #40677c;
  box-shadow: inset 0 1px #2d4959;
  background: var(--seer-sheen), #040f1e;
}
.sealed .seer-locked-item {
  width: 58%;
}
.slot-description {
  position: absolute;
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.item-book-detail {
  margin-left: 1em;
  padding: 1.2em;
  overflow: auto;
  background-color: #030d19;
}
.exhibit {
  display: grid;
  place-items: center;
  width: 90%;
  aspect-ratio: 1;
  margin: 0 auto 0.8em;
  position: relative;
}
.exhibit > * {
  grid-area: 1/1;
}
.exhibit .seer-radar {
  width: 100%;
  opacity: 0.55;
}
.exhibit :is(.seer-locked-item, .item-art) {
  width: 54%;
  height: 54%;
  color: var(--seer-sub);
  filter: drop-shadow(0 3px 6px #000);
}
.caption {
  color: #fff198;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.caption h2,
.caption h3 {
  font: 1.32em/1.35 var(--seer-title);
  color: var(--seer-cyan);
}
.caption h3 {
  font-size: 1.05em;
  margin-top: 0.9em;
}
.caption b {
  color: var(--tint);
  font-weight: normal;
}
.caption p,
.item-book-empty {
  margin-top: 0.6em;
  color: #d7edf5;
}
@container (width < 780px) {
  .item-book {
    grid-template: auto auto minmax(0, 1fr) auto / minmax(0, 1fr);
    gap: 8px;
  }
  .catalog-meter {
    font-size: 0.94em;
    gap: 5px;
  }
  .catalog-meter i {
    display: none;
  }
  .item-book-categories {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 0;
  }
  .item-book-categories button {
    font-size: 0.95em;
    min-height: 40px;
    padding: 3px;
    justify-content: center;
    border-radius: 5px;
  }
  .item-book-grid {
    grid-template-columns: repeat(auto-fill, minmax(3.9em, 1fr));
    gap: 8px;
  }
  .item-book-detail {
    display: grid;
    grid-template-columns: 22% 1fr;
    gap: 12px;
    margin: 0;
    padding: 10px;
    max-height: 28cqh;
  }
  .caption h2 {
    font-size: 1.15em;
  }
  .caption h3 {
    display: inline-block;
    margin: 0.3em 0.5em 0 0;
  }
  .caption p {
    margin: 0.2em 0;
  }
  .exhibit {
    align-self: center;
    margin: 0;
  }
  .shelf {
    padding: 10px;
    gap: 4px;
  }
}
@container (height < 490px) and (width < 780px) {
  .item-book {
    overflow: auto;
    grid-template-rows: auto auto minmax(185px, 1fr) auto;
  }
  .item-book-detail {
    max-height: none;
  }
}
</style>

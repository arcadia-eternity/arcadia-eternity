<script setup lang="ts">
import { computed, ref } from 'vue'
import { Lock, Search } from '@element-plus/icons-vue'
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
  { id: 'relic', title: '遗物' },
  { id: 'gem', title: '招式宝石' },
  { id: 'partner', title: '精灵宝石' },
  { id: 'supply', title: '补给' },
  { id: 'upgrade', title: '强化道具' },
  { id: 'voucher', title: '抽券' },
] as const
type Group = (typeof groups)[number]['id']
interface Entry {
  id: string
  group: Group
  name: string
  detail?: string
  rarity?: Rarity
  family?: string
}
const rarities = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', mythic: '神话' }
const gemFamilyDetails: Partial<Record<string, string>> = {
  supply: '命中后有 30% 概率给自己增加一层指定资源，每招一次',
  expose: '命中后有 40% 概率给对手施加一层指定标记，每招一次',
  'mark-retain': '消耗指定资源后，有 40% 概率返还一层，每招一次',
  recycle: '消耗指定资源时，首层回 20 怒，后续每层多回 10 怒，最多 50 怒',
  assist: '出招时目标带有队友施加的指定标记，威力 +25%',
  storage: '新增至少三层指定资源时，获得最大体力 10% 的护盾',
  imprint: '实际增加指定印记后额外增加一层，每招一次',
  extend: '指定印记的持续时间 +1 回合',
  substitute: '目标带有指定异常时，也满足原招的异常增威条件',
}
const entries = computed(() => {
  const catalog = props.content.rewards
  const rows: Entry[] = []
  for (const relic of catalog.relics) {
    const [name, ...detail] = (relic.label ?? rewardName(relic.id)).split(' · ')
    rows.push({ id: relic.id, group: 'relic', name, detail: detail.join(' · '), rarity: relic.rarity })
  }
  for (const item of catalog.items) {
    if (item.category === 'relic' || expeditionItemId(item.id) !== item.id) continue
    const group = item.partnerGem
      ? 'partner'
      : item.gem
        ? 'gem'
        : ['training', 'chip', 'emblem', 'nature'].includes(item.category)
          ? 'upgrade'
          : 'supply'
    rows.push({
      id: item.id,
      group,
      name: item.nature
        ? '性格药剂 · ' + gameplayName('nature', item.nature, data.getNature(item.nature)?.name)
        : (item.title ?? rewardName(item.id)),
      detail: item.detail,
      rarity: item.rarity,
      family: item.gem?.family,
    })
  }
  for (const [key, count] of Object.entries(pulls)) {
    rows.push({ id: 'voucher.' + key, group: 'voucher', name: count === 1 ? '单抽券' : count + ' 连券' })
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
const query = ref('')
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
</script>

<template>
  <section class="item-book">
    <div class="item-book-tools">
      <label class="item-book-search">
        <Search aria-hidden="true" />
        <input v-model="query" type="search" aria-label="搜索道具" placeholder="搜索道具" />
      </label>
      <span aria-live="polite">{{ count }} / {{ cards.length }}</span>
    </div>
    <div class="item-book-categories" role="group" aria-label="道具分类">
      <button
        v-for="category in groups"
        :key="category.id"
        :aria-pressed="group === category.id"
        @click="group = category.id"
      >
        {{ category.title }}
      </button>
    </div>
    <ul v-if="shown.length" class="item-book-grid" aria-label="图鉴条目" tabindex="0">
      <li v-for="card in shown" :key="card.key" :class="{ locked: !card.isUnlocked }">
        <template v-if="card.isUnlocked">
          <ItemIcon :icon="rewardIcon(card.first.id, card.first.family)" />
          <div>
            <small v-if="card.rarity">{{ card.rarity }}</small>
            <strong>{{ card.name }}</strong>
            <p v-if="card.detail">{{ card.detail }}</p>
          </div>
        </template>
        <template v-else>
          <Lock aria-hidden="true" />
          <span>未解锁</span>
        </template>
      </li>
    </ul>
    <p v-else class="item-book-empty">没有匹配的道具</p>
  </section>
</template>

<style scoped>
.item-book {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 10px;
  min-height: 0;
  padding: clamp(10px, 2cqh, 22px) max(12px, 3cqw) max(12px, env(safe-area-inset-bottom));
}
.item-book-tools,
.item-book-categories,
.item-book-search {
  display: flex;
  align-items: center;
  gap: 8px;
}
.item-book-tools {
  justify-content: space-between;
}
.item-book-search {
  min-width: 0;
}
.item-book-search svg {
  width: 1.2em;
  height: 1.2em;
  flex: none;
}
.item-book-search input {
  width: min(44cqw, 20em);
}
.item-book-categories {
  flex-wrap: wrap;
}
.item-book-grid {
  display: grid;
  align-content: start;
  grid-auto-rows: max-content;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15em), 1fr));
  gap: 8px;
  min-height: 0;
  overflow: auto;
  padding: 2px;
  margin: 0;
  list-style: none;
}
.item-book-grid li {
  display: grid;
  grid-template-columns: 2.5em minmax(0, 1fr);
  align-items: center;
  gap: 0.65em;
  padding: 0.55em 0.65em;
  min-height: 3.7em;
  box-sizing: border-box;
  color: #effaff;
  background: #122c43;
  border: 1px solid #477691;
  border-radius: 8px;
  overflow-wrap: anywhere;
}
.item-book-grid :is(strong, small) {
  display: block;
}
.item-book-grid :is(small, p, .locked) {
  color: #b9ccdc;
}
.item-book-grid p,
.item-book-empty {
  margin: 0;
}
.item-book-grid p {
  font-size: 0.9em;
}
.item-book-grid :is(.item-art, .locked > svg) {
  width: 2.2em;
  height: 2.2em;
  justify-self: center;
}
</style>

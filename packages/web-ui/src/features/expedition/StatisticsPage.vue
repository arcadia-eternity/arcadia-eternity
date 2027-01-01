<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { ArrowLeft } from '@element-plus/icons-vue'
import type { ExpeditionContent, Profile, Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import ArchiveRecords from './ArchiveRecords.vue'
import RunReport from './RunReport.vue'
import { pendingTime, finished } from './playClock'
import { score, duration, sum, fighters, streak, type Result } from './statistics'
import { rewardName, skillName } from './labels'
import { journeyKey, standardLength } from '@arcadia-eternity/expedition'
const props = defineProps<{ content: ExpeditionContent; profile: Profile; attempts?: number; run?: Run | null }>()
defineEmits<{ close: [] }>()
const data = useGameDataStore()
const pending = inject(pendingTime, ref({ total: 0, run: 0 }))
const world = props.content.world!
const tab = ref('生涯总览')
const selected = ref<string>()
const history = computed(() => props.profile.history)
const current = computed(() => {
  const r = props.run
  if (!r || finished(r)) return
  return { ...r, statistics: { ...r.statistics, elapsed: (r.statistics?.elapsed ?? 0) + pending.value.run } }
})
const clears = computed(() => history.value.filter(r => r.cleared))
function selectTab(name: string) {
  tab.value = name
  order.value = 0
  selected.value = undefined
}
function open(r: Result) {
  selected.value = journeyKey(r)
  tab.value = '远征历程'
}
const time = computed(() => duration((props.profile.playMs ?? 0) + pending.value.total))
const totals = computed(() => {
  const p = props.profile,
    collection = Object.values(p.collection),
    n = history.value.length
  return {
    累计出发: props.attempts ?? '—',
    累计通关: p.clears,
    结算通关率: n ? ((100 * clears.value.length) / n).toFixed(1) + '%' : '—',
    最长连续通关: streak(history.value),
    已结算失败: n - clears.value.length,
    主动放弃: p.abandoned ?? (props.attempts === n ? 0 : '—'),
    和平站: sum(history.value.map(r => r.peacefulStops ?? 0)),
    通关家族: p.ribbons.length,
    战斗胜利: p.wins,
    捕捉: sum(collection.map(c => c.captured)),
    孵化: sum(collection.map(c => c.hatched)),
    收集家族: props.content.families.filter(f => p.collection[f.id]).length + ' / ' + props.content.families.length,
  }
})
const records = computed(() => {
  const rows: { label: string; value: string; run: Result }[] = []
  function best(
    label: string,
    metric: (r: Result) => number | undefined,
    format = (v: number) => String(v),
    min = false,
  ) {
    const list = history.value.flatMap(run => {
      const value = metric(run)
      return value === undefined ? [] : [{ run, value }]
    })
    const top = list.sort((a, b) => (min ? a.value - b.value : b.value - a.value))[0]
    if (top) rows.push({ label, value: format(top.value), run: top.run })
  }
  best('最高评分', r => score(r).total)
  best('最快通关', r => (r.cleared && r.statistics?.started ? r.statistics.elapsed : undefined), duration, true)
  best('最长远征', r => (r.statistics?.started ? r.statistics.elapsed : undefined), duration)
  best('最高单次伤害', r => (fighters(r).length ? Math.max(...fighters(r).map(f => f.peak)) : undefined))
  best('最长战斗回合', r => r.statistics?.longest)
  best('最多遗物', r => sum(Object.values(r.relics)))
  return rows
})
const combat = computed(() => {
  const rows = history.value.flatMap(fighters)
  if (!rows.length) return
  const total = (key: 'damage' | 'defeats' | 'taken' | 'healed' | 'crits' | 'falls' | 'switches') =>
    sum(rows.map(f => f[key]))
  return {
    战斗场次: sum(history.value.map(r => r.statistics?.battles ?? 0)),
    战斗回合: sum(history.value.map(r => r.statistics?.turns ?? 0)),
    击败: total('defeats'),
    战败精灵: total('falls'),
    造成伤害: total('damage'),
    承受伤害: total('taken'),
    恢复体力: total('healed'),
    暴击次数: total('crits'),
    换入: total('switches'),
    使用招式: sum(rows.map(f => sum(Object.values(f.casts)))),
  }
})
const supplies = computed(() => {
  const total = (key: 'throws' | 'captures' | 'purchases' | 'spent' | 'refreshes') =>
    sum(history.value.map(r => r.statistics?.[key] ?? 0))
  return {
    消费赛尔豆: total('spent'),
    购买次数: total('purchases'),
    刷新补给: total('refreshes'),
    投掷胶囊: total('throws'),
    捕捉成功: total('captures'),
    捕捉率: total('throws') ? Math.round((total('captures') * 100) / total('throws')) + '%' : '—',
  }
})
const order = ref(0)
const ranking = computed(() => {
  const rows = new Map<string, { label: string; species?: string; values: number[] }>()
  function add(label: string, values: number[], species?: string) {
    const key = species ?? label
    const prior = rows.get(key)
    if (!prior) rows.set(key, { label, species, values })
    else values.forEach((n, i) => (prior.values[i] += n))
  }
  const headers: Record<string, string[]> = {
    精灵: ['出发', '终局在队', '随队通关', '上场', '击败', '伤害'],
    战斗: ['使用次数'],
    补给: ['可选次数', '领取次数', '领取率'],
    遗物: ['持有局数', '通关局数', '总件数'],
    宝石: ['装备数量', '通关装备'],
    地区: ['到访', '随局通关'],
    首领: ['遭遇', '击败', '败北'],
  }
  const heading = headers[tab.value] ?? []
  for (const r of history.value) {
    const win = Number(r.cleared)
    if (tab.value === '精灵') {
      const pet = (species: string, values: number[]) => {
        const starter = props.content.forSpecies(species)?.starter ?? species
        add(world.name(starter), values, starter)
      }
      for (const id of r.starters) pet(props.content.family(id).starter, [1, 0, 0, 0, 0, 0])
      for (const species of new Set(r.team.map(m => props.content.forSpecies(m.species)!.starter)))
        pet(species, [0, 1, win, 0, 0, 0])
      for (const f of fighters(r)) pet(f.species, [0, 0, 0, f.battles, f.defeats, f.damage])
    }
    if (tab.value === '战斗')
      for (const f of fighters(r)) for (const [k, v] of Object.entries(f.casts)) add(skillName(k), [v])
    if (tab.value === '补给')
      for (const [key, row] of Object.entries(r.statistics?.choices ?? {})) {
        const item = props.content.rewards.items.find(item => item.id === key)
        const label = item?.title ?? rewardName(key)
        add(item?.gem?.family ? label.replace(/^定向|宝石$/g, '').split('·')[0] + '宝石' : label, [
          row.shown,
          row.picked,
        ])
      }
    if (tab.value === '首领')
      for (const b of r.statistics?.bosses ?? []) add(world.name(b.species), [1, +b.won, +!b.won], b.species)
    if (tab.value === '地区') for (const id of r.path) add(world.region(id).name, [1, win])
    if (tab.value === '遗物')
      for (const [key, n] of Object.entries(r.relics)) add(rewardName(key).split(' · ')[0], [1, win, n])
    if (tab.value === '宝石')
      for (const m of r.team) {
        for (const [k, skills] of Object.entries(m.gems)) {
          const item = props.content.rewards.item('aim.' + k)
          add((item.title ?? k).replace(/^定向|宝石$/g, '').split('·')[0] + '宝石', [
            skills.length,
            skills.length * win,
          ])
        }
        for (const [k, n] of Object.entries(m.partnerGems ?? {}))
          add(props.content.rewards.item('partner.' + k).title ?? k, [n, n * win])
      }
  }
  if (tab.value === '补给')
    for (const { values } of rows.values()) values.push(Math.round((100 * values[1]) / Math.max(1, values[0])))
  return { heading, rows: [...rows.values()].sort((a, b) => b.values[order.value] - a.values[order.value]) }
})
</script>
<template>
  <header class="stats-head">
    <button class="seer-btn seer-btn--clear" aria-label="关闭统计" @click="$emit('close')"><ArrowLeft />返回</button>
    <nav class="seer-scroll" aria-label="远征统计分类">
      <button
        v-for="name in [
          '生涯总览',
          ...(current ? ['本次远征'] : []),
          '战斗',
          '精灵',
          '补给',
          '遗物',
          '宝石',
          '地区',
          '首领',
          '远征历程',
        ]"
        class="seer-tab"
        :key="name"
        :aria-pressed="tab === name"
        @click="selectTab(name)"
      >
        {{ name }}
      </button>
    </nav>
  </header>
  <ArchiveRecords v-if="tab === '远征历程'" :initial="selected" :content="content" :profile="profile" />
  <div v-else :key="tab" class="ledger seer-scroll">
    <template v-if="tab === '生涯总览'">
      <div class="hero seer-arena">
        <div>
          累计游玩时间<strong>{{ time }}</strong>
        </div>
        <dl>
          <div v-for="(n, k) in totals" :key="k">
            <dt>{{ k }}</dt>
            <dd>{{ n }}</dd>
          </div>
        </dl>
      </div>
      <h2 v-if="history.length > 1">最近远征 <small>已完成站数</small></h2>
      <div v-if="history.length > 1" class="chart seer-scroll seer-scan">
        <button
          class="seer-btn seer-btn--clear"
          v-for="r in history.slice(0, 20).reverse()"
          :key="journeyKey(r)"
          :class="{ clear: r.cleared }"
          :aria-label="'第 ' + (r.serial + 1) + ' 次 · ' + r.wins + ' 站'"
          @click="open(r)"
        >
          {{ r.wins }}<i :style="{ height: Math.max(3, (78 * r.wins) / standardLength) + '%' }" />
        </button>
      </div>
      <button v-else-if="history.length" class="latest seer-slot" @click="open(history[0])">
        第 {{ history[0].serial + 1 }} 次 · {{ world.story(history[0].story).title
        }}<strong>{{ history[0].wins }} 站 · {{ score(history[0]).total }} 分 ›</strong>
      </button>
      <p v-else>暂无已结束的远征</p>
      <h2 class="seer-section-title" v-if="records.length">个人纪录</h2>
      <div class="records">
        <button class="seer-slot" v-for="r in records" :key="r.label" @click="open(r.run)">
          {{ r.label }}<b>{{ r.value }}</b
          ><small>第 {{ r.run.serial + 1 }} 次 ›</small>
        </button>
      </div>
    </template>
    <RunReport v-else-if="tab === '本次远征' && current" :run="current" :content="content" />
    <template v-else>
      <h2>
        {{ tab }}统计 <small>已结算 {{ history.length }} 局</small>
      </h2>
      <template v-if="tab === '补给'">
        <dl>
          <div v-for="(n, k) in supplies" :key="k">
            <dt>{{ k }}</dt>
            <dd>{{ n }}</dd>
          </div>
        </dl>
        <p class="seer-notice">仅统计领取或跳过时的免费选项</p></template
      >
      <dl v-if="tab === '战斗' && combat">
        <div v-for="(n, k) in combat" :key="k">
          <dt>{{ k }}</dt>
          <dd>{{ n.toLocaleString() }}</dd>
        </div>
      </dl>
      <p class="seer-notice" v-if="tab === '战斗' || tab === '首领' || tab === '精灵'">战斗明细自统计功能启用后记录</p>
      <p class="seer-notice" v-if="tab === '宝石' || tab === '遗物'">按结算时持有的道具统计</p>
      <div v-if="ranking.rows.length" class="scroll seer-scroll">
        <table>
          <thead>
            <tr>
              <th>{{ tab === '战斗' ? '招式' : tab }}</th>
              <th v-for="(label, i) in ranking.heading" :key="label">
                <button class="seer-tab" :aria-pressed="order === i" @click="order = i">
                  {{ label }}{{ order === i ? ' ↓' : '' }}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in ranking.rows" :key="r.species ?? r.label">
              <td>
                <PetIcon
                  v-if="r.species"
                  :species="data.getSpecies(r.species)"
                  :id="data.getSpecies(r.species)?.num"
                />{{ r.label }}
              </td>
              <td v-for="(v, i) in r.values" :key="i">
                {{ v.toLocaleString() }}{{ tab === '补给' && i === 2 ? '%' : '' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>暂无记录</p>
    </template>
  </div>
</template>
<style scoped>
.field-book .stats-head nav {
  transform: none;
  flex-wrap: nowrap;
  overflow: auto;
  justify-content: start;
  min-width: 0;
}
.stats-head button {
  white-space: nowrap;
  flex: none;
}
.stats-head nav button {
  font-family: var(--seer-title);
  padding-inline: 0.8em;
}
.ledger {
  overflow: auto;
  padding: clamp(14px, 3cqw, 42px) max(4cqw, (100% - 1120px)/2);
}
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  overflow-wrap: anywhere;
  align-items: center;
  gap: 2em;
  padding: clamp(20px, 2.8cqw, 38px);
  text-align: center;
}
.hero strong {
  display: block;
  color: var(--seer-gold);
  font-family: var(--seer-number);
  font-size: clamp(32px, 4.8cqw, 64px);
  letter-spacing: 0.02em;
}
dl,
.records {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1em;
  margin: 0;
}
dt,
small,
p:not(.seer-notice) {
  color: #afd3e8;
  font-weight: 400;
}
dd {
  margin: 0;
  font: 1.42em var(--seer-number);
  color: var(--seer-green);
}
h2 {
  font: 1.2em var(--seer-title);
  color: var(--seer-cyan);
  margin: 1.2em 0 0.7em;
}
h2 small {
  font-size: 0.68em;
  margin-left: 1em;
}
.records {
  grid-template-columns: repeat(3, 1fr);
}
.records button {
  display: grid;
  grid-template-columns: 1fr auto;
  text-align: left;
  justify-items: start;
  font-family: var(--seer-title);
  padding: 0.8em;
}
.records b {
  color: #ffe198;
  font-size: 1.25em;
  grid-area: 1/2/3;
}
.chart {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid #6b9cbb;
  height: clamp(90px, 21cqh, 200px);
  overflow: auto;
}
.ledger .chart button {
  width: 5%;
  min-width: 24px;
  flex-direction: column;
  justify-content: end;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 0.8em;
}
.chart i {
  display: block;
  flex-shrink: 0;
  width: 75%;
  max-height: 78%;
  border-radius: 4px 4px 0 0;
  background: linear-gradient(#6ee6ec, #187399);
}
.chart .clear i {
  background: linear-gradient(#ffe99e, #c78b41);
}
.scroll {
  overflow: auto;
  margin-top: 1em;
}
table {
  width: 100%;
  border-collapse: collapse;
  white-space: nowrap;
  text-align: right;
}
td,
th {
  padding: 0.5em;
  border-bottom: 1px solid #ffffff20;
}
th button {
  margin-left: auto;
}
td:first-child,
th:first-child {
  text-align: left;
}
td:first-child {
  display: flex;
  align-items: center;
  gap: 0.7em;
}
td :deep(.pet-icon) {
  width: 44px;
  height: 44px;
}
@container (width<760px) {
  .hero {
    grid-template-columns: 1fr;
    gap: 1em;
  }
  .records {
    grid-template-columns: 1fr 1fr;
  }
  dl {
    grid-template-columns: repeat(3, 1fr);
  }
}
@container (width<520px) {
  .records {
    grid-template-columns: 1fr;
  }
  dl {
    grid-template-columns: 1fr 1fr;
  }
  .stats-head nav button {
    padding-inline: 0.5em;
  }
}
.ledger .latest {
  margin-top: 1em;
  justify-content: space-between;
  width: 100%;
  color: var(--seer-text);
}
.latest strong {
  color: #ffe198;
}
.field-book .stats-head {
  background: linear-gradient(#172b3b, #030c18);
  border-bottom: 1px solid var(--seer-rim);
  min-width: 0;
}
@container (width<700px) and (height>560px) {
  .field-book .stats-head nav {
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
  }
  .stats-head nav button {
    min-height: 36px;
    padding: 0.3em 0.55em;
  }
}
</style>

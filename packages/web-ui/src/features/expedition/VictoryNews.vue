<script setup lang="ts">
import { computed } from 'vue'
import { capsuleChoices, pulls, type ExpeditionContent, type Run } from '@arcadia-eternity/expedition'
import { skillName, rewardName } from './labels'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon, type ItemIcon as Icon } from './itemArt'

const props = defineProps<{ content: ExpeditionContent; run: Run; omitMoves?: boolean }>()
const news = computed(() => {
  const { report, unlock } = props.run
  const name = props.content.world!.name
  const rows: { text: string; icons: Icon[] }[] = []
  const add = (text: string, ...icons: Icon[]) => rows.push({ text, icons })
  if (unlock) add('领悟 ' + skillName(unlock.skill))
  for (const earned of props.run.otherUnlocks ?? []) add('领悟 ' + skillName(earned.skill))
  if (!report) return rows
  for (const hatch of report.hatched) {
    const pet = name(props.content.family(hatch.family).starter)
    add('孵化 ' + pet + (hatch.hidden ? ' · ' + skillName(hatch.hidden) : ''), { asset: 'egg' })
  }
  for (const key of Object.keys(pulls) as (keyof typeof pulls)[]) {
    const count = report.tickets[key]
    if (count) add((pulls[key] === 1 ? '单抽券' : pulls[key] + ' 连券') + ' × ' + count, rewardIcon('voucher.' + key))
  }
  for (const [key, count] of Object.entries(report.items ?? {})) {
    const item = props.content.rewards.items.find(item => item.id === key)
    const capsule = capsuleChoices.find(c => key === 'capsule.' + c.key)
    const title = capsule?.name ?? (item?.title || rewardName(key)).split(' · ')[0]
    add(title + (count > 1 ? ' × ' + count : ''), rewardIcon(key, item?.gem?.family))
  }
  for (const g of report.growth) {
    if (g.from) add(name(g.from) + ' 进化为 ' + name(g.species))
    for (const s of props.omitMoves ? [] : g.moves)
      add(name(g.species) + (g.equipped.includes(s) ? ' 学会 ' : ' 可回忆 ') + skillName(s))
  }
  if (report.income) {
    const sources = report.relics ?? []
    const labels = sources.map(key => rewardName(key).split(' · ')[0]).join('、')
    add(
      (labels ? labels + ' · ' : '') + '赛尔豆 +' + report.income,
      ...sources.map(key => rewardIcon(key)),
      rewardIcon('coins'),
    )
  }
  for (const g of report.growth) add(name(g.species) + ' Lv.' + g.level)
  return rows
})
</script>
<template>
  <ul v-if="news.length" class="news" :class="{ compact: omitMoves }" tabindex="0" aria-label="战后收获">
    <li v-for="({ text, icons }, i) in news" :key="i">
      <ItemIcon v-for="(icon, j) in icons" :key="j" :icon="icon" />
      <span>{{ text }}</span>
    </li>
  </ul>
</template>
<style scoped>
.news {
  display: flex;
  flex: 1 0 100%;
  min-width: 0;
  max-width: 100%;
  gap: 1em;
  overflow-x: auto;
  scrollbar-width: thin;
  padding-bottom: 2px;
  color: var(--battle-cyan);
  font-size: 0.92em;
}
.news li {
  display: inline-flex;
  align-items: center;
  gap: 0.25em;
  flex: none;
  white-space: nowrap;
}
.news.compact {
  flex: 0 0 100%;
}
.news li:first-child {
  color: var(--battle-gold);
}
</style>

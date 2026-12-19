<script setup lang="ts">
import { computed } from 'vue'
import { pulls, type ExpeditionContent, type Run } from '@arcadia-eternity/expedition'
import { skillName, rewardName } from './labels'

const props = defineProps<{ content: ExpeditionContent; run: Run; omitMoves?: boolean }>()
const news = computed(() => {
  const { report, unlock } = props.run
  const name = props.content.world!.name
  const rows: string[] = []
  if (unlock) rows.push('领悟 ' + skillName(unlock.skill))
  for (const earned of props.run.otherUnlocks ?? []) rows.push('领悟 ' + skillName(earned.skill))
  if (!report) return rows
  for (const hatch of report.hatched) {
    const pet = name(props.content.family(hatch.family).starter)
    rows.push('孵化 ' + pet + (hatch.hidden ? ' · ' + skillName(hatch.hidden) : ''))
  }
  for (const key of Object.keys(pulls) as (keyof typeof pulls)[]) {
    const count = report.tickets[key]
    if (count) rows.push((pulls[key] === 1 ? '单抽券' : pulls[key] + ' 连券') + ' × ' + count)
  }
  for (const g of report.growth) {
    if (g.from) rows.push(name(g.from) + ' 进化为 ' + name(g.species))
    for (const s of props.omitMoves ? [] : g.moves)
      rows.push(name(g.species) + (g.equipped.includes(s) ? ' 学会 ' : ' 可回忆 ') + skillName(s))
  }
  if (report.income) {
    const sources = report.relics?.map(key => rewardName(key).split(' · ')[0]).join('、')
    rows.push((sources ? sources + ' · ' : '') + '赛尔豆 +' + report.income)
  }
  for (const g of report.growth) rows.push(name(g.species) + ' Lv.' + g.level)
  return rows
})
</script>
<template>
  <ul v-if="news.length" class="news" :class="{ compact: omitMoves }" tabindex="0" aria-label="战后收获">
    <li v-for="(text, i) in news" :key="i">{{ text }}</li>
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
  flex: none;
  white-space: nowrap;
}
.news.compact {
  flex: none;
}
.news li:first-child {
  color: var(--battle-gold);
}
</style>

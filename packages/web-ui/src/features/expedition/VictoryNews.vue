<script setup lang="ts">
import { computed } from 'vue'
import { capsuleChoices, pulls, type ExpeditionContent, type Run } from '@arcadia-eternity/expedition'
import { skillName, rewardName, hiddenSkillName, hatchDetail } from './labels'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { Top } from '@element-plus/icons-vue'
import ItemIcon from './ItemIcon.vue'
import { rewardIcon, type ItemIcon as Icon } from './itemArt'

const props = defineProps<{ content: ExpeditionContent; run: Run; omitMoves?: boolean }>()
const data = useGameDataStore()
const evolutions = computed(() => {
  if (props.run.phase.kind !== 'cleared') return []
  return (props.run.report?.growth ?? []).flatMap(({ from, species }) => (from ? [{ from, species }] : []))
})
const news = computed(() => {
  const { report, unlock } = props.run
  const name = props.content.world!.name
  const rows: { text: string; icons: Icon[]; income?: boolean }[] = []
  const add = (text: string, ...icons: Icon[]) => rows.push({ text, icons })
  if (unlock) add('解锁 ' + hiddenSkillName(props.content, unlock.family, unlock.skill))
  for (const earned of props.run.otherUnlocks ?? [])
    add('解锁 ' + hiddenSkillName(props.content, earned.family, earned.skill))
  if (!report) return rows
  if (report.trainerEgg) add(name(props.content.family(report.trainerEgg).starter) + '精元蛋 × 1', { asset: 'egg' })
  if (report.candyPerMember) add('终战队员各获糖果 × ' + report.candyPerMember)
  for (const family of report.friendshipCandy ?? [])
    add(name(props.content.family(family).starter) + '亲密度奖励 · 糖果 × 1')
  for (const [family, count] of Object.entries(report.eventCandy ?? {}))
    add(name(props.content.family(family).starter) + '糖果 × ' + count)
  for (const hatch of report.hatched) {
    const pet = name(props.content.family(hatch.family).starter)
    add(['孵化 ' + pet, hatchDetail(props.content, hatch)].filter(Boolean).join(' · '), {
      asset: 'egg',
    })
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
    for (const s of props.omitMoves ? [] : g.moves)
      add(name(g.species) + (g.equipped.includes(s) ? ' 学会 ' : ' 可回忆 ') + skillName(s))
  }
  if (report.income) {
    const sources = report.relics ?? []
    const labels = sources.map(key => rewardName(key).split(' · ')[0]).join('、')
    rows.push({
      text: (labels ? labels + ' · ' : '') + '赛尔豆 +' + report.income,
      icons: sources.map(key => rewardIcon(key)),
      income: true,
    })
  }
  for (const g of report.growth)
    add(name(g.species) + ' Lv.' + g.level + (g.experienceGain ? ' · 经验 +' + g.experienceGain : ''))
  return rows
})
</script>
<template>
  <ul v-if="evolutions.length" class="evolutions" role="status" aria-label="进化">
    <li v-for="({ from, species }, i) in evolutions" :key="i">
      <PetIcon :species="data.getSpecies(species)" aria-hidden="true" />
      <Top aria-hidden="true" />
      <strong>{{ content.world!.name(from) }} 进化为 {{ content.world!.name(species) }}</strong>
    </li>
  </ul>
  <ul v-if="news.length" class="news seer-scroll" :class="{ compact: omitMoves }" tabindex="0" aria-label="战后收获">
    <li v-for="({ text, icons, income }, i) in news" :key="i">
      <ItemIcon v-for="(icon, j) in icons" :key="j" :icon="icon" />
      <i v-if="income" class="seer-bean" aria-hidden="true"></i><span>{{ text }}</span>
    </li>
  </ul>
</template>
<style scoped>
.evolutions {
  flex: 0 0 100%;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0;
}
.evolutions li {
  display: flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.3em 0.65em;
  border-radius: 8px;
  background: #102840;
  color: var(--battle-gold);
}
.evolutions .pet-icon {
  width: 2.4em;
  height: 2.4em;
  flex: none;
}
.evolutions svg {
  width: 1em;
  height: 1em;
  flex: none;
}
.news {
  display: flex;
  flex: 1 0 100%;
  min-width: 0;
  max-width: 100%;
  gap: 1em;
  overflow-x: auto;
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

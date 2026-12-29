<script setup lang="ts">
import { computed } from 'vue'
import type { ExpeditionContent, Run } from '@arcadia-eternity/expedition'
import { date, duration, score, fighters, battles, type Result } from './statistics'
const props = defineProps<{ run: Run | Result; content: ExpeditionContent }>()
const points = computed(() => ('cleared' in props.run ? score(props.run) : null))
const stats = computed(() => props.run.statistics)
</script>
<template>
  <section class="report seer-scroll">
    <div v-if="points" class="points">
      <strong>{{ points.total }} 分</strong> 行程 {{ points.route }} / 70 · 通关 {{ points.clear }} / 20 · 存活
      {{ points.survivors }} / 10
    </div>
    <p>
      {{ run.wins }} 站 · {{ battles(run) }} 胜 · {{ duration(stats?.elapsed) }}
      <span v-if="stats?.turns !== undefined"> · {{ stats.turns }} 回合</span>
    </p>
    <small v-if="stats?.updated">{{ stats.started ? date(stats.started) : '—' }} → {{ date(stats.updated) }}</small>
    <p v-if="stats?.battles">
      捕捉 {{ stats.captures ?? 0 }} / {{ stats.throws ?? 0 }} · 购买 {{ stats.purchases ?? 0 }} 次 · 消费
      {{ stats.spent ?? 0 }} 赛尔豆
    </p>
    <p v-if="stats?.lostTo">败北时对手 · {{ content.world!.name(stats.lostTo) }}</p>
    <table class="seer-scan" v-if="fighters(run).length">
      <thead>
        <tr>
          <th>精灵</th>
          <th>上场</th>
          <th>击败</th>
          <th>伤害</th>
          <th>承伤</th>
          <th>回血</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(m, i) in fighters(run)" :key="i">
          <td>{{ content.world!.name(m.species) }}</td>
          <td>{{ m.battles }}</td>
          <td>{{ m.defeats }}</td>
          <td>{{ m.damage }}</td>
          <td>{{ m.taken }}</td>
          <td>{{ m.healed }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
<style scoped>
.report {
  overflow: auto;
  margin-bottom: 1em;
}
.points {
  color: #cceaf6;
  display: flex;
  align-items: center;
  gap: 1em;
  flex-wrap: wrap;
  font-size: 0.88em;
}
.points strong {
  font: 1.7em var(--seer-number);
  color: #ffe27b;
}
.report small {
  color: #9fc6dc;
}
table {
  width: 100%;
  font-size: 0.9em;
  text-align: right;
  white-space: nowrap;
}
th,
td {
  padding: 0.4em;
  border-bottom: 1px solid #ffffff20;
}
th {
  color: var(--seer-cyan);
  font: 1.06em var(--seer-title);
}
:is(td, th):first-child {
  text-align: left;
}
</style>

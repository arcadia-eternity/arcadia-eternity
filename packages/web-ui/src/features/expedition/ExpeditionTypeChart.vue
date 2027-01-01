<script setup lang="ts">
import { computed, ref } from 'vue'
import { elementMultiplier, type Element } from '@arcadia-eternity/const'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'

const props = defineProps<{ initial?: Element }>()
const data = useGameDataStore()
const elements = computed(() =>
  data.elementCatalog.elements.map(({ id, name }) => ({
    id,
    name: gameplayName('element', id, name),
  })),
)
const choice = ref(props.initial)
const selected = computed(() => elements.value.find(e => e.id === choice.value) ?? elements.value[0])
const tables = computed(() => {
  const current = selected.value.id
  return ['进攻', '防守'].map(direction => {
    const groups = new Map<number, typeof elements.value>()
    for (const target of elements.value) {
      const rate =
        direction === '进攻'
          ? elementMultiplier(data.elementMultipliers, current, target.id)
          : elementMultiplier(data.elementMultipliers, target.id, current)
      const group = groups.get(rate) ?? []
      group.push(target)
      groups.set(rate, group)
    }
    return { direction, rows: [...groups].sort(([a], [b]) => b - a) }
  })
})
</script>
<template>
  <section v-if="selected" class="chart seer-scroll" aria-label="属性克制表">
    <div class="choices" role="group" aria-label="选择属性">
      <button
        class="seer-tab"
        v-for="e in elements"
        :key="e.id"
        :aria-pressed="selected.id === e.id"
        @click="choice = e.id"
      >
        <ElementIcon :element="e.id" aria-hidden="true" />{{ e.name }}
      </button>
    </div>
    <div class="tables">
      <section class="seer-inset seer-scan" v-for="{ direction, rows } in tables" :key="direction">
        <h2 class="seer-section-title">{{ selected.name }} · {{ direction }}</h2>
        <div v-for="[rate, targets] in rows" :key="rate" class="rate">
          <strong :class="{ high: rate > 1, low: rate < 1 }">{{ rate }}×</strong>
          <div class="targets">
            <span v-for="target in targets" :key="target.id"
              ><ElementIcon :element="target.id" aria-hidden="true" />{{ target.name }}</span
            >
          </div>
        </div>
      </section>
    </div>
  </section>
</template>
<style scoped>
.chart {
  overflow: auto;
  padding: clamp(10px, 2cqw, 32px);
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(5.4em, 1fr));
  gap: 6px;
}
.choices button {
  padding-inline: 3px;
}
.tables {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1em;
  margin-top: 1em;
}
.tables h2 {
  margin: 0;
  padding: 0.7em;
  font-size: 1.15em;
}
.rate {
  display: flex;
  align-items: center;
  padding: 0.8em;
  border-top: 1px solid #27475d;
}
strong {
  flex: none;
  width: 3.6em;
  font: 1.2em var(--seer-number);
  color: #b7cbd9;
}
.high {
  color: #ffad81;
}
.low {
  color: #7fdcff;
}
.targets,
.targets span {
  display: flex;
  align-items: center;
  gap: 0.3em;
}
.targets {
  flex-wrap: wrap;
  gap: 0.6em 1em;
}
@container (width < 700px) {
  .tables {
    grid-template-columns: 1fr;
  }
  .choices {
    grid-template-columns: repeat(4, 1fr);
  }
}
</style>

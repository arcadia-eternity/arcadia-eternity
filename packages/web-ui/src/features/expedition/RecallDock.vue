<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { recallWindow, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import { skillName, skillUpgrades } from './labels'
import PartnerArt from './PartnerArt.vue'

const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const panel = computed(() => recallWindow(props.content, props.current))
const selected = ref('')
watch(panel, () => {
  selected.value = ''
})
const choice = computed(() => panel.value.choices.find(x => x.move === selected.value))
function decide(old?: string) {
  const { actions, learn, stop } = panel.value
  actions.execute(choice.value ? learn(choice.value.move, old ?? null) : stop())
  emit('change', actions.checkpoint.state)
}
function details(move: string) {
  const { member } = panel.value
  const base = props.content.rewards.preview?.(member, move) ?? props.content.index.getSkill(move)
  return [
    base.power && '威力 ' + base.power,
    '怒耗 ' + base.rage,
    ...skillUpgrades(member, move).map(id => props.content.rewards.item(id).title),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>
<template>
  <section class="exp-dock recall-dock" aria-label="回忆招式">
    <header>
      <h2>{{ panel.member.name }} · 回忆 {{ panel.remaining }} 次</h2>
      <button v-if="choice" @click="selected = ''">返回</button>
      <button v-else @click="decide()">结束回忆</button>
    </header>
    <div class="study">
      <PartnerArt :species="panel.member.species" />
      <div>
        <template v-if="choice">
          <h3>{{ skillName(choice.move) }}</h3>
          <button v-if="!choice.replace.length" @click="decide()">装入空槽</button>
          <button v-for="old in choice.replace" :key="old" @click="decide(old)">
            替换{{ skillName(old) }}<small>{{ details(old) }}</small>
          </button>
        </template>
        <button v-for="item in choice ? [] : panel.choices" :key="item.move" @click="selected = item.move">
          {{ skillName(item.move) }}<small>{{ details(item.move) }}</small>
        </button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.recall-dock {
  overflow: auto;
  background: linear-gradient(115deg, #07172fee, #102e42e6);
}
.study {
  display: grid;
  grid-template-columns: min(22cqw, 180px) minmax(0, 1fr);
  gap: 2cqw;
  align-items: center;
}
.study > div:last-child {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
}
h3 {
  grid-column: 1/-1;
}
button {
  padding: 8px 12px;
  min-height: 44px;
}
small {
  display: block;
  color: #b6e8fc;
}
</style>

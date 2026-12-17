<script setup lang="ts">
import { skillName } from './labels'
import ItemTray from './ItemTray.vue'
import { capsuleChoices, type Capsule, type Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
const data = useGameDataStore()
const props = defineProps<{ run: Run; busy: boolean }>()
const emit = defineEmits<{ throw: [key: Capsule]; pass: []; recruit: [choice: string] }>()
function supplies() {
  return capsuleChoices
    .map(({ key, name, detail }) => ({
      key,
      name,
      detail,
      quantity: props.run.capsules[key],
      enabled: !props.busy,
    }))
    .filter(i => i.quantity > 0)
}
</script>
<template>
  <section
    v-if="run.phase.kind === 'capture' || run.phase.kind === 'recruit'"
    class="battle-dock expedition-capture"
    aria-live="polite"
  >
    <div class="target">
      <PetIcon
        class="portrait"
        :id="data.getSpecies(run.phase.target.species)?.num"
        :species="data.getSpecies(run.phase.target.species)"
      />
      <div>
        {{ run.phase.target.name }}<small>Lv.{{ run.phase.target.level }}</small>
        <small v-if="run.phase.hidden"
          >{{ run.phase.kind === 'recruit' ? '解锁隐技' : '隐技' }} · {{ skillName(run.phase.hidden) }}</small
        >
      </div>
    </div>
    <h2>
      {{
        run.phase.kind === 'recruit'
          ? run.phase.attempt === 0
            ? '邀战胜利'
            : '捕捉成功'
          : run.phase.attempt
            ? '捕捉失败'
            : '捕捉'
      }}
    </h2>
    <template v-if="run.phase.kind === 'capture'">
      <div class="battle-dock__commands"><ItemTray :items="supplies()" @use="emit('throw', $event)" /></div>
      <button class="battle-control self-center" :disabled="busy" @click="emit('pass')">放弃捕捉</button>
    </template>
    <div v-else class="actions">
      <button v-if="run.team.length < 6" class="battle-control" :disabled="busy" @click="emit('recruit', 'append')">
        加入队伍
      </button>
      <template v-else>
        <button
          v-for="m in run.team"
          :key="m.id"
          class="battle-control"
          :disabled="busy"
          @click="emit('recruit', m.id)"
        >
          换下 {{ m.name }} Lv.{{ m.level }}
        </button>
      </template>
      <button class="battle-control" :disabled="busy" @click="emit('recruit', 'keep')">保留原队伍</button>
    </div>
  </section>
</template>
<style scoped>
.target {
  grid-row: 1 / -1;
  display: flex;
  justify-content: center;
  gap: 16px;
  align-items: center;
  font-size: 26px;
  font-weight: bold;
  color: var(--battle-text);
}
.portrait {
  width: 94px;
  height: 94px;
}
.target small {
  display: block;
  font-size: 18px;
  color: var(--battle-cyan);
}
h2 {
  grid-column: 2 / -1;
  color: var(--battle-gold);
  align-self: center;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 3px;
}
.actions {
  grid-column: 2 / -1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.actions button {
  font-size: 18px;
  padding: 12px 24px;
  min-height: 62px;
}
.actions button:last-child {
  margin-left: auto;
  color: var(--battle-muted);
}
.actions button:not(:last-child) {
  border-color: var(--battle-cyan);
}
@media (max-width: 650px) {
  .battle-theme > .expedition-capture {
    display: flex;
    flex-direction: column;
    max-height: 100%;
    overflow: auto;
  }
}
</style>

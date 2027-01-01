<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { computed, ref } from 'vue'
import { joiningMember, openingMember, type ExpeditionContent } from '@arcadia-eternity/expedition'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import ExpeditionBag from './ExpeditionBag.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'
import BagSlots from './BagSlots.vue'
import { skillName } from './labels'
import ItemTray from './ItemTray.vue'
import { capsuleChoices, type Capsule, type Run } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
const data = useGameDataStore()
const props = defineProps<{ run: Run; busy: boolean; content: ExpeditionContent }>()
const emit = defineEmits<{ throw: [key: Capsule]; pass: []; recruit: [choice: string] }>()
const hasVacancy = computed(() => props.run.team.length < 6)
const selecting = ref(false)
const selected = ref('')
const outgoing = computed(() => props.run.team.find(m => m.id === selected.value))
const incoming = computed(() =>
  props.run.phase.kind === 'recruit' ? joiningMember(props.content, props.run.phase.target) : undefined,
)
const nextLead = computed(() => {
  if (!incoming.value || !selected.value) return
  const { run } = props
  const team = run.team.map(m => (m.id === selected.value ? incoming.value! : m))
  return openingMember({ ...run, team, lead: team[0].id })
})
function join() {
  if (props.busy) return
  if (hasVacancy.value) {
    emit('recruit', 'append')
    return
  }
  selecting.value = true
}
function confirm() {
  if (!outgoing.value || props.busy) return
  emit('recruit', selected.value)
  selecting.value = false
  selected.value = ''
}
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
    class="battle-dock expedition-capture seer-scroll"
    :class="{ recruiting: run.phase.kind === 'recruit' }"
    aria-live="polite"
  >
    <div class="target">
      <PetIcon
        class="portrait"
        :id="data.getSpecies((incoming ?? run.phase.target).species)?.num"
        :species="data.getSpecies((incoming ?? run.phase.target).species)"
      />
      <div>
        {{ (incoming ?? run.phase.target).name }}<small>Lv.{{ run.phase.target.level }}</small>
        <small v-if="run.story === 'stargazer' && run.wins === 60 && run.phase.kind === 'capture'"
          >「吾曾以为，星辰的轨迹皆有定数。下一段路，容吾同行，可好？」</small
        >
        <small v-if="run.phase.hidden"
          >{{ run.phase.kind === 'recruit' ? '解锁隐技' : '隐技' }} · {{ skillName(run.phase.hidden) }}</small
        >
      </div>
    </div>
    <h2>
      {{
        run.phase.kind === 'recruit'
          ? run.phase.gift
            ? '新伙伴'
            : run.phase.attempt === 0
              ? '邀战胜利'
              : '捕捉成功'
          : run.phase.attempt
            ? '捕捉失败'
            : '捕捉'
      }}
    </h2>
    <template v-if="run.phase.kind === 'capture'">
      <div class="battle-dock__commands"><ItemTray :items="supplies()" @use="emit('throw', $event)" /></div>
      <button class="battle-control seer-glass-surface self-center" :disabled="busy" @click="emit('pass')">放弃捕捉</button>
    </template>
    <div v-else class="actions">
      <button class="battle-control seer-glass-surface" :disabled="busy" @click="join">
        {{ hasVacancy ? '加入队伍' : '选择离队队员' }}
      </button>
      <ExpeditionSelection
        v-if="!hasVacancy && selecting && incoming"
        title="招募入队"
        @close="
          () => {
            selecting = false
            selected = ''
          }
        "
      >
        <ExpeditionBag :run="run" :member="incoming" :selected="selected" status="入队" @select="selected = $event">
          <template #profile
            ><strong>当前队伍 {{ run.team.length }}/6</strong></template
          >
          <div class="comparison">
            <section v-for="m in outgoing ? [incoming, outgoing] : [incoming]" :key="m.id">
              <ExpeditionMemberHeader :member="m" :status="m.id === incoming.id ? '入队' : '离队'" />
              <BagSlots :member="m" :content="content" compact />
            </section>
          </div>
        </ExpeditionBag>
        <template #actions>
          <span v-if="nextLead && nextLead.id !== openingMember(run)?.id">新首发 {{ nextLead.name }}</span>
          <SeerButton variant="reflect" tone="gold" :disabled="!outgoing || busy" @click="confirm">
            {{ outgoing ? '换下 ' + outgoing.name + '，招募 ' + incoming.name : '确认招募 ' + incoming.name }}
          </SeerButton>
        </template>
      </ExpeditionSelection>
      <button class="battle-control seer-glass-surface" :disabled="busy" @click="emit('recruit', 'keep')">保留原队伍</button>
    </div>
  </section>
</template>
<style scoped>
.comparison {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
  gap: 1rem;
}
.comparison section {
  min-width: 0;
  --tone: var(--seer-green);
}
.comparison section + section {
  --tone: #ff8c76;
}
.comparison section :deep(.status) {
  color: var(--tone);
  border: 1px solid;
  padding: 2px 6px;
  transform: skew(-10deg);
}
.comparison :deep(.member-header) {
  padding-top: 0;
}
.comparison :deep(.portrait) {
  height: 2.6rem;
  width: 2.6rem;
}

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
.actions > button {
  font-size: 18px;
  padding: 12px 24px;
  min-height: 62px;
}
.actions > button:last-child {
  margin-left: auto;
  color: var(--battle-muted);
}
.actions > button:not(:last-child) {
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
.battle-shell.battle-portrait .expedition-capture {
  display: flex;
  flex-direction: column;
  overflow: auto;
  padding-block: 4px;
  background: linear-gradient(#21364a, #081421);
}
.battle-portrait .expedition-capture:not(.recruiting) .target {
  font-size: 20px;
}
.battle-portrait .expedition-capture:not(.recruiting) .portrait {
  flex: none;
  width: 64px;
  height: 64px;
}
.battle-portrait .expedition-capture:not(.recruiting) .target small {
  font-size: 15px;
}
.battle-portrait .expedition-capture .battle-dock__commands {
  /* The portrait tray sizes its three rows from this size container. */
  flex: 1 0 162px;
}
.battle-portrait .expedition-capture > .battle-control {
  flex: none;
  white-space: nowrap;
}
.battle-shell.battle-portrait .expedition-capture.recruiting {
  justify-content: safe center;
  gap: 24px;
  padding: 16px;
}
.battle-portrait .recruiting h2 {
  order: -1;
}
.battle-portrait .recruiting .target {
  overflow-wrap: anywhere;
}
.battle-portrait .recruiting .portrait {
  flex: none;
}
@media (max-width: 960px) and (orientation: landscape) {
  .battle-shell:not(.battle-portrait) .recruiting {
    grid-template: 60px 110px / 520px minmax(0, 1fr);
    gap: 6px 32px;
    padding-inline: 36px;
    background: linear-gradient(#21364a, #081421);
  }
  .recruiting h2 {
    grid-area: 1 / 1;
    justify-self: center;
    font-size: 40px;
  }
  .recruiting .target {
    grid-area: 2 / 1;
    font-size: 36px;
  }
  .recruiting .target small {
    font-size: 28px;
  }
  .recruiting .actions {
    grid-area: 1 / 2 / -1;
    gap: 28px;
  }
  .recruiting .actions > button {
    min-height: 152px;
    font-size: 44px;
    border-radius: 22px;
  }
}
@media (max-width: 960px) {
  .recruiting .actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .recruiting .actions > button {
    margin: 0;
    padding-inline: 4px;
    font-weight: 700;
  }
  .recruiting .actions > button:first-child {
    background: linear-gradient(#7cffee, #37c6cb);
    color: #122b39;
  }
}
</style>

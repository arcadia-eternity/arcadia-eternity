<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowDownBold, CloseBold, Collection } from '@element-plus/icons-vue'
import i18next from 'i18next'
import type { arenaRoster } from '@arcadia-eternity/expedition'
import { skillName } from './labels'
import PartnerArt from './PartnerArt.vue'

const props = defineProps<{ cards: ReturnType<typeof arenaRoster> }>()
defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const filters = ['全部', '已见', '未见'] as const
const filter = ref<(typeof filters)[number]>('全部')
const known = computed(() => props.cards.filter(c => c.details).length)
const entries = computed(() =>
  props.cards
    .map((card, i) => ({ ...card, number: String(i + 1).padStart(2, '0') }))
    .filter(card => filter.value === '全部' || (filter.value === '已见') === !!card.details)
    .sort((a, b) => Number(!!b.details) - Number(!!a.details)),
)
function species(id: string) {
  return i18next.t(id + '.name', { ns: 'species', defaultValue: '' })
}
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="arena-album" aria-label="选手图鉴" @close="$emit('close')">
      <header>
        <Collection aria-hidden="true" />
        <h2>选手图鉴</h2>
        <strong>{{ known }} / {{ cards.length }}</strong>
        <button type="button" aria-label="关闭图鉴" @click="dialog?.close()"><CloseBold /></button>
      </header>
      <nav aria-label="收集进度">
        <button v-for="tab in filters" :key="tab" type="button" :aria-pressed="filter === tab" @click="filter = tab">
          {{ tab }}
        </button>
        <small>沙漠之鹰 · 限时公演</small>
      </nav>
      <ul :key="filter">
        <li v-for="entry in entries" :key="entry.name" :class="{ sealed: !entry.details }">
          <details v-if="entry.details">
            <summary>
              <div class="plate">
                <PartnerArt :species="entry.details.form ?? entry.details.team[0].species" />
                <small>№ {{ entry.number }}</small>
              </div>
              <div class="bio">
                <h3>
                  {{ entry.name }} <small>{{ species(entry.details.form ?? entry.details.team[0].species) }}</small>
                </h3>
                <p>{{ entry.clue }}</p>
              </div>
              <ArrowDownBold aria-hidden="true" />
            </summary>
            <div class="record">
              <p v-if="entry.details.form">登场时是{{ species(entry.details.team[0].species) }}</p>
              <p v-for="member in entry.details.team" :key="member.name">
                <b>{{ entry.details.team.length === 1 ? '配招' : member.name + ' · ' + species(member.species) }}</b>
                {{ member.skills.map(skillName).join('、') }}
              </p>
              <p><b>交过手</b>{{ entry.details.opponents.join('、') }}</p>
            </div>
          </details>
          <template v-else>
            <div class="plate" aria-hidden="true">
              <b>?</b><small>№ {{ entry.number }}</small>
            </div>
            <div class="bio">
              <h3>{{ entry.name }}</h3>
              <p>{{ entry.clue }}</p>
            </div>
          </template>
        </li>
        <li v-if="!entries.length" class="blank">{{ known ? '全员到齐！' : '看完一场，点亮双方选手。' }}</li>
      </ul>
    </dialog>
  </Teleport>
</template>

<style scoped>
.arena-album {
  margin: auto;
  width: min(920px, 96vw);
  height: min(740px, 92dvh);
  border: 2px solid #e8b76e;
  border-radius: 18px;
  padding: 0;
  overflow: hidden;
  background: #39212a;
  color: #ffedc1;
  font:
    16px/1.4 system-ui,
    sans-serif;
  box-shadow: 0 20px 80px #190b0eba;
  container-type: inline-size;
}
.arena-album[open] {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
}
.arena-album::backdrop {
  background: #140d19bf;
}
header,
nav,
summary,
.sealed,
h3,
button {
  display: flex;
  align-items: center;
}
header {
  padding: 10px 14px 10px 22px;
  background: linear-gradient(120deg, #ab4028, #782432 70%);
  gap: 10px;
  border-bottom: 1px solid #f9ca72;
}
svg {
  width: 1.2em;
  height: 1.2em;
  flex: none;
}
header > svg {
  font-size: 23px;
}
h2 {
  font-size: 1.38em;
  font-weight: 900;
  letter-spacing: 0.08em;
}
header strong {
  font-variant-numeric: tabular-nums;
  background: #4e152c99;
  border-radius: 16px;
  padding: 2px 12px;
  color: #ffdc83;
}
button,
summary {
  cursor: pointer;
}
button {
  color: inherit;
  font: inherit;
  font-weight: 750;
  justify-content: center;
  border-radius: 9px;
  min-height: 42px;
  min-width: 44px;
}
header button {
  margin-left: auto;
  background: #48132966;
}
nav {
  padding: 10px 16px;
  gap: 6px;
}
nav button {
  padding: 0 18px;
}
nav button[aria-pressed='true'] {
  background: #ffd27c;
  color: #521f24;
}
button:hover {
  box-shadow: inset 0 0 0 1px #ffd27c;
}
button:focus-visible,
summary:focus-visible {
  outline: 3px solid #2d9aba;
  outline-offset: -3px;
}
nav small {
  margin-left: auto;
  color: #dfbb96;
}
ul {
  overflow: auto;
  overscroll-behavior: contain;
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: max-content;
  align-content: start;
  align-items: start;
  padding: 0 16px 16px;
  scrollbar-color: #ae715a transparent;
}
li {
  list-style: none;
  color: #4b251f;
  background: linear-gradient(110deg, #ffe4a1, #fff2cf);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 3px #1f1319;
}
summary,
.sealed {
  min-height: 106px;
  gap: 14px;
  padding: 10px 14px 10px 10px;
}
summary {
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
summary svg {
  margin-left: auto;
  width: 14px;
  color: #9a4128;
}
details[open] summary svg {
  transform: rotate(180deg);
}
.plate {
  flex: none;
  width: 78px;
  height: 86px;
  display: grid;
  grid-template-rows: 1fr auto;
  align-items: center;
  text-align: center;
  border: 1px solid #b86f38;
  border-radius: 8px;
  background: radial-gradient(ellipse at 50% 27%, #fff0ad, #f0a94f);
  overflow: hidden;
}
.plate small {
  font:
    700 12px/1.6 ui-monospace,
    monospace;
  background: #872e26;
  color: #ffedc1;
}
.partner-art {
  height: 62px;
}
.sealed {
  background: #50333a;
  color: #ebcfaf;
  box-shadow: inset 0 0 0 1px #805652;
}
.sealed .plate {
  background: #38222b;
  border-color: #845853;
}
.sealed .plate b {
  font:
    900 44px Georgia,
    serif;
  color: #93675d;
}
.sealed .plate small {
  background: #654047;
  color: #e1b593;
}
h3 {
  gap: 0.45em;
  font-size: 1.09em;
  font-weight: 900;
  flex-wrap: wrap;
}
h3 small {
  font-size: 0.78em;
  color: #9e462b;
  font-weight: 700;
}
.bio p {
  margin-top: 4px;
  font-size: 0.89em;
}
.sealed p {
  color: #dcb9a6;
}
.record {
  margin: 0 14px;
  border-top: 1px dashed #a6714a;
  padding: 10px 0;
  font-size: 0.9em;
}
.record b {
  margin-right: 0.65em;
  color: #973723;
}
.record p + p {
  margin-top: 5px;
}
.blank {
  text-align: center;
  padding: 20px;
  grid-column: 1/-1;
}
@container (width < 680px) {
  ul {
    grid-template-columns: 1fr;
    padding: 0 9px 9px;
    gap: 8px;
  }
  nav {
    padding: 6px 9px;
  }
  nav button {
    padding: 0 14px;
  }
  nav small {
    display: none;
  }
  header {
    padding: 6px 9px 6px 14px;
    gap: 7px;
  }
  h2 {
    font-size: 1.18em;
  }
  summary,
  .sealed {
    gap: 10px;
    min-height: 94px;
    padding: 8px;
  }
  .plate {
    width: 64px;
    height: 78px;
  }
  .partner-art {
    height: 56px;
  }
}
</style>

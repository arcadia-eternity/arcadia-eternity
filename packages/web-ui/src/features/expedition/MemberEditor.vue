<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import i18next from 'i18next'
import ContentDescription from '@/components/ContentDescription'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import type { Run } from './run'
import type { Roster } from './roster'

const props = defineProps<{ run: Run; index: number; catalog: Roster; name: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
const pet = computed(() => props.run.team[props.index])
const species = computed(() => props.catalog.get(pet.value.num))
const slot = ref(0)
const moveName = (id: string) => i18next.t(`${id}.name`, { ns: 'skill', nsSeparator: false, defaultValue: id })
const markName = (id: string) =>
  i18next.t(`${id}.name`, { ns: ['mark_emblem', 'mark_ability', 'mark'], nsSeparator: false, defaultValue: id })
const climax = (id: string) => props.catalog.skill(id).category === 'Climax'
const choices = computed(() =>
  props.catalog
    .pool(pet.value.num)
    .filter(move => !pet.value.moves.includes(move.id) && climax(move.id) === climax(pet.value.moves[slot.value])),
)
function lead() {
  const team = props.run.team
  team.unshift(...team.splice(props.index, 1))
  dialog.value?.close()
}
function heal() {
  const run = props.run
  if (pet.value.hp && run.medicine) {
    run.medicine--
    pet.value.hp = Math.min(1, pet.value.hp + 0.55)
  } else if (!pet.value.hp && run.revives) {
    run.revives--
    pet.value.hp = 0.6
  }
}
function equip(id: string) {
  const run = props.run
  if (pet.value.emblem === id) {
    run.stones++
    pet.value.emblem = ''
  } else if (run.stones || pet.value.emblem) {
    if (!pet.value.emblem) run.stones--
    pet.value.emblem = id
  }
}
</script>

<template>
  <dialog ref="dialog" class="editor" aria-label="精灵整备" @close="emit('close')">
    <header class="line">
      <h2>{{ name }} · {{ Math.ceil(pet.hp * 100) }}%</h2>
      <button @click="dialog?.close()">完成</button>
    </header>
    <div class="row">
      <button :disabled="!index || !pet.hp" @click="lead">设为首发</button>
      <button :disabled="pet.hp === 1 || (pet.hp ? !run.medicine : !run.revives)" @click="heal">
        {{ pet.hp ? `治疗 55% · ${run.medicine}` : `复活 60% · ${run.revives}` }}
      </button>
      <button :aria-pressed="pet.stance === 'swift'" @click="pet.stance = 'swift'">速攻 · 速度</button>
      <button :aria-pressed="pet.stance === 'guard'" @click="pet.stance = 'guard'">坚守 · 体力</button>
    </div>
    <div v-for="id in species.ability.slice(0, 1)" :key="id" class="detail">
      <strong>特性 · {{ markName(id) }}</strong>
      <ContentDescription namespace="mark_ability" :content-id="id" />
    </div>
    <div v-for="id in species.emblem" :key="id" class="detail">
      <button :disabled="!run.stones && !pet.emblem" :aria-pressed="pet.emblem === id" @click="equip(id)">
        {{ pet.emblem === id ? '卸下' : '装备' }}{{ markName(id) }} · 纹章石 {{ run.stones }}
      </button>
      <ContentDescription namespace="mark_emblem" :content-id="id" />
    </div>
    <h3>替换技能</h3>
    <div class="row">
      <button v-for="(id, position) of pet.moves" :key="id" :aria-pressed="slot === position" @click="slot = position">
        {{ climax(id) ? '必杀 · ' : '' }}{{ moveName(id) }}
      </button>
    </div>
    <div v-for="move in [catalog.skill(pet.moves[slot]), ...choices]" :key="move.id" class="detail">
      <div class="line">
        <strong class="row"><ElementIcon :element="move.element" :size="20" />{{ moveName(move.id) }}</strong>
        <span>威力 {{ move.power }} · 怒气 {{ move.rage }} · 命中 {{ move.accuracy }}</span>
        <button v-if="move.id !== pet.moves[slot]" @click="pet.moves[slot] = move.id">换入</button>
        <strong v-else>已装备</strong>
      </div>
      <ContentDescription namespace="skill" :content-id="move.id" :context="{ skill: move }" />
    </div>
  </dialog>
</template>

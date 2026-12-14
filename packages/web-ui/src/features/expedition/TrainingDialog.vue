<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import i18next from 'i18next'
import PetIcon from '@/components/PetIcon.vue'
import ContentDescription from '@/components/ContentDescription'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { emblems, type Run, type Target } from './run'
import { recallable, study } from './growth'
import type { Roster } from './roster'

const props = defineProps<{
  run: Run
  catalog: Roster
  name: (num: number) => string
  action: { kind: 'lesson'; index: number; id: string } | { kind: 'memory' | 'stones' }
}>()
const emit = defineEmits<{ close: []; apply: [target: Target] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
const title = { stones: '装备纹章', memory: '回忆蘑菇', lesson: '新招领悟' }
const skillName = (id: string) => i18next.t(`${id}.name`, { ns: 'skill', nsSeparator: false, defaultValue: id })
const markName = (id: string) =>
  i18next.t(`${id}.name`, { ns: ['mark_emblem', 'mark'], nsSeparator: false, defaultValue: id })
const candidates = computed(() =>
  props.run.team
    .map((pet, index) => ({
      index,
      pet,
      options: props.action.kind === 'stones' ? emblems(pet, props.catalog) : recallable(pet),
    }))
    .filter(entry => entry.options.length),
)
const index = ref(props.action.kind === 'lesson' ? props.action.index : candidates.value[0].index)
const selected = ref(props.action.kind === 'lesson' ? props.action.id : '')
const pet = computed(() => props.run.team[index.value])
const options = computed(() => candidates.value.find(entry => entry.index === index.value)?.options ?? [])
const move = computed(() => (selected.value ? props.catalog.skill(selected.value) : undefined))
const slots = computed(() =>
  pet.value.moves
    .map((id, slot) => ({ skill: props.catalog.skill(id), slot }))
    .filter(entry => (entry.skill.category === 'Climax') === (move.value?.category === 'Climax')),
)
function selectMember(position: number) {
  index.value = position
  selected.value = ''
}
function replace(slot: number) {
  if (props.action.kind === 'lesson') {
    if (study(pet.value, props.catalog, slot, selected.value)) emit('close')
  } else emit('apply', { kind: 'memory', index: index.value, id: selected.value, slot })
}
</script>

<template>
  <dialog ref="dialog" class="editor training" :aria-label="title[action.kind]" @close="emit('close')">
    <header class="line">
      <h2>{{ title[action.kind] }} · {{ name(pet.num) }}</h2>
      <button @click="dialog?.close()">返回</button>
    </header>
    <template v-if="action.kind !== 'lesson'">
      <div class="row">
        <button
          v-for="entry in candidates"
          :key="entry.pet.family"
          class="row"
          :aria-pressed="entry.index === index"
          @click="selectMember(entry.index)"
        >
          <PetIcon :id="entry.pet.num" :species="catalog.get(entry.pet.num)" />{{ name(entry.pet.num) }}
        </button>
      </div>
      <template v-if="action.kind === 'stones'">
        <p v-if="pet.emblem">将替换{{ markName(pet.emblem) }}</p>
        <div v-for="id in options" :key="id" class="detail">
          <div class="line">
            <strong>{{ markName(id) }}</strong>
            <button class="primary" @click="emit('apply', { kind: 'stones', index, id })">装备纹章</button>
          </div>
          <ContentDescription namespace="mark_emblem" :content-id="id" />
        </div>
      </template>
      <div v-else class="row detour">
        <button v-for="id in options" :key="id" class="row" :aria-pressed="selected === id" @click="selected = id">
          <ElementIcon :element="catalog.skill(id).element" :size="18" />{{ skillName(id) }}
        </button>
      </div>
    </template>
    <template v-if="move">
      <div class="detail learned">
        <div class="line">
          <strong class="row"><ElementIcon :element="move.element" :size="24" />{{ skillName(move.id) }}</strong>
          <span>威力 {{ move.power }} · 怒气 {{ move.rage }} · 命中 {{ move.accuracy }}</span>
        </div>
        <ContentDescription namespace="skill" :content-id="move.id" :context="{ skill: move }" />
      </div>
      <h3 v-if="pet.moves.includes(move.id)">已装备</h3>
      <template v-else>
        <h3>替换哪一招？</h3>
        <div v-for="{ skill, slot } in slots" :key="skill.id" class="detail">
          <div class="line">
            <button class="row" @click="replace(slot)">
              <ElementIcon :element="skill.element" :size="18" />替换{{ skillName(skill.id) }}
            </button>
            <span>威力 {{ skill.power }} · 怒气 {{ skill.rage }} · 命中 {{ skill.accuracy }}</span>
          </div>
          <ContentDescription namespace="skill" :content-id="skill.id" :context="{ skill }" />
        </div>
      </template>
    </template>
  </dialog>
</template>

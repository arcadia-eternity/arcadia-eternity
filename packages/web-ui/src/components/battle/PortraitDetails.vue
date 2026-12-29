<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PetMessage, SkillMessage } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import ContentDescription from '@/components/ContentDescription'
import { SkillMarkRelationService } from '@/services/skillMarkRelationService'
import { skillName, skillType, knownSkills, skillStat, skillDescription } from './commandDock'
import ElementIcon from './ElementIcon.vue'
import BattlePetDetails from './BattlePetDetails.vue'
import PortraitPet from './PortraitPet.vue'
import PortraitPager from './PortraitPager.vue'
import BattleMarkInfo from './BattleMarkInfo.vue'
import PortraitSheet from './PortraitSheet.vue'

const props = defineProps<{
  start: number
  team?: PetMessage[]
  side?: string
  foe?: PetMessage
  skills: SkillMessage[]
  actor?: string
}>()
const emit = defineEmits<{ close: [] }>()
const selectedPet = ref(props.team ? props.start : 0)
const selectedSkill = ref<number | undefined>(props.team ? undefined : props.start)
const inspecting = computed(() => selectedSkill.value !== undefined)
const pet = computed(() => props.team?.[selectedPet.value])
const moves = computed(() => (pet.value ? knownSkills(pet.value) : props.skills))
const index = computed(() => selectedSkill.value ?? selectedPet.value)
const choices = computed(() => (inspecting.value ? moves.value : props.team!))
const data = useGameDataStore()
const relations = computed(() => {
  const service = new SkillMarkRelationService(data.skills.byId, data.marks.byId, data.effectMarkRelations)
  return moves.value.map(skill => service.analyzeSkillMarkRelations(skill.baseId).relatedMarks.slice(0, 3))
})
function select(i: number) {
  if (inspecting.value) selectedSkill.value = i
  else selectedPet.value = i
}
</script>
<template>
  <PortraitSheet
    :title="inspecting ? '技能详情' : '精灵详情'"
    :step="index"
    :nested="!!team && inspecting"
    @back="selectedSkill = undefined"
    @close="emit('close')"
    v-slot="{ expanded }"
  >
    <PortraitPager :key="Number(inspecting)" :index="index" :count="choices.length" @select="select">
      <template v-if="!inspecting">
        <BattlePetDetails
          v-for="(p, i) in team"
          :key="p.id"
          class="slide"
          :inert="index !== i"
          :pet="p"
          :foe="foe"
          :side="side"
          :expanded="expanded"
          interactive
          @skill="selectedSkill = $event"
        />
      </template>
      <template v-else>
        <section class="slide single" v-for="(s, i) in moves" :key="s.id" :inert="index !== i">
          <header :class="{ nested: team }">
            <ElementIcon :element="s.element" :size="35" />
            <div>
              <h3>
                {{ skillName(s) }} <small>{{ skillType(s) }}</small>
              </h3>
              {{ pet?.name ?? actor }}
            </div>
          </header>
          <div class="read seer-effects">
            <div class="stats">
              <span
                >威力 <b>{{ skillStat(s, 'power') }}</b></span
              ><span
                >怒气 <b>{{ skillStat(s, 'rage') }}</b></span
              ><span
                >命中 <b>{{ skillStat(s, 'accuracy') }}</b></span
              >
            </div>
            <ContentDescription
              class="effect"
              namespace="skill"
              :content-id="s.baseId"
              :context="{ skill: s }"
              :fallback="skillDescription(s)"
            />
            <BattleMarkInfo
              v-for="r in relations[i]"
              :key="r.markId + r.relationType"
              :mark-id="r.markId"
              :relation="r"
              show-description
            />
            <div v-if="expanded" class="other">
              <button v-for="(other, j) in moves" :key="other.id" @click="select(j)">
                {{ skillName(other) }}　威力 {{ skillStat(other, 'power') }}　怒气 {{ skillStat(other, 'rage') }}
              </button>
            </div>
          </div>
        </section>
      </template>
    </PortraitPager>
    <nav class="quick">
      <button
        class="seer-slot"
        v-for="(item, i) in choices"
        :key="item.id"
        :aria-pressed="index === i"
        @click="select(i)"
      >
        <PortraitPet v-if="'speciesID' in item" :pet="item" compact />
        <template v-else>{{ skillName(item) }}</template>
      </button>
    </nav>
  </PortraitSheet>
</template>
<style scoped>
.slide {
  padding: 0 12px;
  display: flex;
  flex-direction: column;
}
.slide[inert] {
  contain: size;
}
header {
  display: flex;
  align-items: center;
  gap: 11px;
  flex: none;
  margin: 0 6px 6px;
  padding: 0 32px 6px 0;
  border-bottom: 1px solid #20546b;
}
header.nested {
  padding-left: 26px;
}
.read {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #286783 transparent;
}
h3 small {
  font: 12px var(--battle-body);
  color: #aac5d5;
}
.stats {
  display: flex;
  gap: 8px;
  margin-top: auto;
  color: #afc7d8;
  font-size: 12px;
  flex-wrap: wrap;
}
.stats b {
  color: #ebfbff;
}
.single {
  color: #a9cede;
}
.single h3 {
  color: #ffe471;
  font: 20px/1.4 var(--battle-title);
  margin: 0;
}
.single .stats {
  justify-content: space-around;
  padding: 6px 0;
  background: #0b263b;
  font-size: 14px;
}
.single .stats b {
  color: #ffe87a;
  font-size: 16px;
}
.effect {
  font-size: 15px;
  line-height: 1.65;
  margin: 14px 4px;
  color: white;
}
.other button {
  display: block;
  width: 100%;
  padding: 8px;
  border-top: 1px solid #17334d;
  text-align: left;
}
.quick {
  flex: none;
  display: flex;
  gap: 5px;
  padding-top: 6px;
  margin: 6px 12px 0;
  border-top: 1px solid #20546b;
  --portrait-size: 32px;
}
.quick button {
  min-width: 0;
  flex: 1;
  min-height: 40px;
  color: #97cdde;
  font: 13px/1.15 var(--battle-title);
  padding: 2px 4px;
  overflow-wrap: anywhere;
}
.quick button[aria-pressed='true'] {
  color: #77f8ff;
}
</style>

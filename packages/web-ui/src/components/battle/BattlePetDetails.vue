<script setup lang="ts">
import { computed } from 'vue'
import type { PetMessage } from '@arcadia-eternity/const'
import ContentDescription from '@/components/ContentDescription'
import { knownSkills, skillName, skillType, skillDescription, skillStat, climax } from './commandDock'
import PortraitPet from './PortraitPet.vue'
import ElementIcon from './ElementIcon.vue'

const props = defineProps<{
  pet: PetMessage
  side?: string
  foe?: PetMessage
  interactive?: boolean
  expanded?: boolean
}>()
const emit = defineEmits<{ skill: [index: number] }>()
const moves = computed(() => knownSkills(props.pet))
</script>
<template>
  <section class="pet-details" :class="{ expanded }">
    <header><PortraitPet :pet="pet" :foe="foe" :side="side" /></header>
    <div class="read seer-effects">
      <div class="moves" v-if="moves.length">
        <component
          :is="interactive ? 'button' : 'div'"
          v-for="(s, j) in moves"
          :key="s.id"
          class="seer-cut"
          :class="{ 'seer-cut--gold ultimate': climax(s) }"
          @click="interactive && emit('skill', j)"
        >
          <span class="movename"
            ><ElementIcon :element="s.element" :size="18" />{{ skillName(s) }}<small>{{ skillType(s) }}</small></span
          >
          <ContentDescription
            class="summary"
            :depth="2"
            namespace="skill"
            :content-id="s.baseId"
            :fallback="skillDescription(s)"
            :context="{ skill: s }"
          />
          <span class="stats">
            <span
              >怒气 <b>{{ skillStat(s, 'rage') }}</b></span
            >
            <span
              >威力 <b>{{ skillStat(s, 'power') }}</b></span
            >
            <span
              >命中 <b>{{ skillStat(s, 'accuracy') }}</b></span
            >
          </span>
        </component>
      </div>
      <p v-else>{{ pet.isUnknown ? '该精灵尚未出现过，信息未知' : '暂无已知技能' }}</p>
    </div>
  </section>
</template>
<style scoped>
.pet-details {
  color: #e4f6ff;
  font: 13px/1.55 var(--battle-body);
}
header {
  display: flex;
  align-items: center;
  gap: 11px;
  flex: none;
  margin: 0 6px 6px;
  padding: 0 var(--close-space, 0px) 6px 0;
  --portrait-size: 47px;
  border-bottom: 1px solid #20546b;
}
.read {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #286783 transparent;
}
.moves {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.moves .seer-cut {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 9px 10px 10px;
  text-align: left;
}
.moves .ultimate {
  grid-column: 1/-1;
}
.movename {
  font: 15px var(--battle-title);
  color: var(--seer-edge);
  display: flex;
  align-items: center;
  gap: 5px;
}
.ultimate .movename {
  color: #ffe077;
}
.movename small {
  font: 12px var(--battle-body);
  color: #a6bbcd;
}
.summary {
  color: #e3f5ff;
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.stats {
  display: flex;
  gap: 8px;
  margin-top: auto;
  color: #b7cadd;
  line-height: 1.5;
  font-size: 12px;
  flex-wrap: wrap;
}
.stats b {
  color: #ebfbff;
}
.expanded .moves .seer-cut {
  padding-block: 17px;
  gap: 9px;
}
</style>

<script setup lang="ts">
import type { SkillMessage } from '@arcadia-eternity/const'
import ContentDescription from '@/components/ContentDescription'
import ElementIcon from './ElementIcon.vue'
import { skillName, skillType, skillDescription, skillStat, climax } from './commandDock'

defineProps<{ skill: SkillMessage; interactive?: boolean; expanded?: boolean }>()
</script>

<template>
  <component
    :is="interactive ? 'button' : 'div'"
    class="seer-cut seer-effects"
    :class="{ 'seer-cut--gold': climax(skill), expanded }"
    :type="interactive ? 'button' : undefined"
  >
    <span class="movename"
      ><ElementIcon :element="skill.element" :size="18" />{{ skillName(skill)
      }}<small>{{ skillType(skill) }}</small></span
    >
    <ContentDescription
      class="summary"
      nested
      namespace="skill"
      :content-id="skill.baseId"
      :fallback="skillDescription(skill)"
      :context="{ skill: skill }"
    />
    <span class="stats">
      <span
        >怒气 <b>{{ skillStat(skill, 'rage') }}</b></span
      >
      <span
        >威力 <b>{{ skillStat(skill, 'power') }}</b></span
      >
      <span
        >命中 <b>{{ skillStat(skill, 'accuracy') }}</b></span
      >
    </span>
  </component>
</template>

<style scoped>
.seer-cut {
  font: 13px/1.55 var(--battle-body, var(--seer-body));
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 9px 10px 10px;
  text-align: left;
}
.movename {
  font: 15px var(--battle-title, var(--seer-title));
  color: var(--seer-edge);
  display: flex;
  align-items: center;
  gap: 5px;
}
.seer-cut--gold .movename {
  color: #ffe077;
}
.movename small {
  font: 12px var(--battle-body, var(--seer-body));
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
.seer-cut.expanded {
  padding-block: 17px;
  gap: 9px;
}
</style>

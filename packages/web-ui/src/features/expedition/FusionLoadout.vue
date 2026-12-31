<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { defaultEditorSkillSlots } from '@arcadia-eternity/const'
import { computed, ref } from 'vue'
import {
  climaxLevel,
  fusionMember,
  standardPartnerGems,
  type ExpeditionContent,
  type FusionSetup,
  type FusionOption,
} from '@arcadia-eternity/expedition'
import ExpeditionSelection from './ExpeditionSelection.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import PartnerArt from './PartnerArt.vue'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import ExpeditionTraits from './ExpeditionTraits.vue'
import { skillName } from './labels'

const props = defineProps<{ content: ExpeditionContent; options: FusionOption }>()
const emit = defineEmits<{ close: []; apply: [setup: FusionSetup] }>()
const limit = defaultEditorSkillSlots.normalMax
const choices = ref([...props.options.moves])
const form = computed(() => fusionMember(props.content, props.options, choices.value))
const gems = computed(() => standardPartnerGems.filter(g => form.value.partnerGems?.[g.id]))
function rank(member: string, skill: string) {
  return choices.value.findIndex(m => m.member === member && m.skill === skill) + 1
}
function toggle(member: string, skill: string) {
  const i = rank(member, skill)
  if (i) choices.value.splice(i - 1, 1)
  else if (choices.value.length < limit && !choices.value.some(m => m.skill === skill))
    choices.value.push({ member, skill })
}
function apply(active: boolean) {
  const [a, b] = props.options.pair
  const moves = active ? choices.value : props.options.moves
  emit('apply', {
    species: props.options.rule.species,
    members: [a.id, b.id],
    moves: moves.map(m => ({ ...m })),
    active,
  })
}
</script>
<template>
  <ExpeditionSelection :title="options.pair.map(m => m.name).join('与') + ' · 合体'" @close="emit('close')">
    <div class="loadout">
      <aside class="seer-display">
        <ExpeditionMemberHeader :member="form" fusion />
        <div class="fusion-stage seer-pedestal">
          <div class="seer-radar seer-radar--segments" aria-hidden="true"></div>
          <PartnerArt :species="options.rule.species" />
        </div>
        <ExpeditionTraits :fusion="options" />
        <p v-if="gems.length" class="chips">
          <span v-for="g in gems" :key="g.id">{{ g.name }} × {{ form.partnerGems?.[g.id] }}</span>
        </p>
        <ol>
          <li v-for="m in choices" :key="m.skill">{{ skillName(m.skill) }}</li>
        </ol>
        <b>{{ form.level < climaxLevel ? climaxLevel + ' 级必杀' : '必杀' }} · {{ skillName(options.rule.climax) }}</b>
      </aside>
      <section v-for="source in options.pair" :key="source.id">
        <h3 class="seer-section-title">{{ source.name }}</h3>
        <template v-for="choice in options.pool" :key="choice.member + choice.skill">
          <button
            class="seer-skill"
            v-if="choice.member === source.id"
            type="button"
            :aria-pressed="!!rank(source.id, choice.skill)"
            :disabled="
              !rank(source.id, choice.skill) && (choices.length >= limit || choices.some(m => m.skill === choice.skill))
            "
            @click="toggle(source.id, choice.skill)"
          >
            <b>{{ rank(source.id, choice.skill) || '+' }}</b>
            <ExpeditionSkill
              :content="content"
              :member="rank(source.id, choice.skill) ? form : source"
              :move="choice.skill"
            />
          </button>
        </template>
      </section>
    </div>
    <template #actions>
      <div class="controls">
        <span>普通技能 {{ choices.length }} / {{ limit }} · {{ form.name }}倒下时两只同时倒下</span>
        <button class="seer-btn seer-btn--clear" v-if="options.active" type="button" @click="apply(false)">解体</button>
        <SeerButton variant="reflect" tone="gold" :disabled="!choices.length" @click="apply(true)">
          {{ options.active ? '保存配招' : '合体' }}
        </SeerButton>
      </div>
    </template>
  </ExpeditionSelection>
</template>
<style scoped>
.loadout {
  max-width: 78rem;
  margin: auto;
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
}
.controls {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.controls span {
  flex: 1 1 16rem;
}
.controls button {
  white-space: nowrap;
  min-width: 6rem;
}
.fusion-stage {
  color: #27eaff99;
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
}
.fusion-stage .seer-radar {
  position: absolute;
  height: 96%;
  z-index: -1;
}
.partner-art {
  position: relative;
  z-index: 1;
  height: clamp(5rem, 18vh, 12rem);
  margin: 0.5rem auto;
}
.partner-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
aside {
  position: sticky;
  top: 0;
  grid-column: 2;
  grid-row: 1;
  padding: 1rem;
}
h3 {
  margin: 0.7rem 0;
}
ol {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-block: 0.4em;
  color: var(--seer-cyan);
}
aside > b {
  color: var(--seer-gold);
}
p,
li {
  line-height: 1.55;
}
.chips {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  color: #8ae2ff;
}
.loadout .seer-skill {
  width: 100%;
  margin-bottom: 0.5rem;
  display: grid;
  grid-template-columns: 1.5rem 1fr;
  align-items: start;
  gap: 0.5rem;
  text-align: left;
  padding: 0.75rem;
}
.loadout .seer-skill[aria-pressed='true'] {
  border-color: var(--seer-gold);
  box-shadow: inset 0 0 10px #ffc52940;
}
.loadout .seer-skill b {
  color: var(--seer-green);
  font: 1.15rem var(--seer-number);
}
.loadout .seer-skill:disabled {
  opacity: 0.65;
}
@media (max-width: 850px) {
  .loadout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  aside {
    position: static;
    grid-column: 1/-1;
  }
  .fusion-stage {
    display: none;
  }
}
@media (max-width: 530px) {
  .loadout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  kaiyiMember,
  standardPartnerGems,
  type ExpeditionContent,
  type KaiyiSetup,
  type kaiyiOptions,
} from '@arcadia-eternity/expedition'
import ExpeditionSelection from './ExpeditionSelection.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import PartnerArt from './PartnerArt.vue'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import { skillName } from './labels'

const props = defineProps<{ content: ExpeditionContent; options: NonNullable<ReturnType<typeof kaiyiOptions>> }>()
const emit = defineEmits<{ close: []; apply: [setup: KaiyiSetup] }>()
const choices = ref([...props.options.moves])
const form = computed(() => kaiyiMember(props.content, props.options.pair, choices.value))
const gems = computed(() => standardPartnerGems.filter(g => form.value.partnerGems?.[g.id]))
function rank(member: string, skill: string) {
  return choices.value.findIndex(m => m.member === member && m.skill === skill) + 1
}
function toggle(member: string, skill: string) {
  const i = rank(member, skill)
  if (i) choices.value.splice(i - 1, 1)
  else if (choices.value.length < 4 && !choices.value.some(m => m.skill === skill))
    choices.value.push({ member, skill })
}
function apply(active: boolean) {
  const [a, b] = props.options.pair
  emit('apply', { members: [a.id, b.id], moves: choices.value.map(m => ({ ...m })), active })
}
</script>
<template>
  <ExpeditionSelection title="雷伊与凯萨 · 合体" @close="emit('close')">
    <div class="loadout">
      <aside>
        <ExpeditionMemberHeader :member="form" />
        <PartnerArt species="pet_kaiyi" />
        <h3>雷炎交织</h3>
        <p>电系攻击命中后转为炎热，火系攻击命中后转为雷暴天。</p>
        <p v-if="gems.length" class="chips">
          <span v-for="g in gems" :key="g.id">{{ g.name }} × {{ form.partnerGems?.[g.id] }}</span>
        </p>
        <ol>
          <li v-for="m in choices" :key="m.skill">{{ skillName(m.skill) }}</li>
        </ol>
        <b>必杀 · 雷鸣炎破斩</b>
      </aside>
      <section v-for="source in options.pair" :key="source.id">
        <h3>{{ source.name }}</h3>
        <template v-for="choice in options.pool" :key="choice.member + choice.skill">
          <button
            v-if="choice.member === source.id"
            type="button"
            :aria-pressed="!!rank(source.id, choice.skill)"
            :disabled="
              !rank(source.id, choice.skill) && (choices.length >= 4 || choices.some(m => m.skill === choice.skill))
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
        <span>普通技能 {{ choices.length }} / 4 · 凯伊倒下时两只同时倒下</span>
        <button
          v-if="options.active"
          type="button"
          @click="
            emit('apply', { members: [options.pair[0].id, options.pair[1].id], moves: options.moves, active: false })
          "
        >
          解体
        </button>
        <button type="button" :disabled="!choices.length" @click="apply(true)">
          {{ options.active ? '保存配招' : '合体' }}
        </button>
      </div></template
    >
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
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.controls button {
  white-space: nowrap;
  width: auto;
  display: inline-flex;
  justify-content: center;
  align-items: center;
}
.controls button:last-child {
  background: #147060;
  border-color: #63dbc7;
  min-width: 6rem;
}
.partner-art {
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
  max-height: calc(100dvh - 12rem);
  overflow: auto;
  background: #142a43;
  border-radius: 1rem;
  padding: 1rem;
}
h3 {
  margin: 0.7rem 0;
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
section button {
  width: 100%;
  margin-bottom: 0.5rem;
  display: grid;
  grid-template-columns: 1.5rem 1fr;
  align-items: start;
  gap: 0.5rem;
  text-align: left;
  background: #172f4a;
  color: inherit;
  border: 1px solid #42617e;
  padding: 0.75rem;
  border-radius: 0.6rem;
}
section button[aria-pressed='true'] {
  background: #16465a;
  border-color: #72ebcf;
}
section button b {
  color: #92f5da;
  font-size: 1.05rem;
}
section button:disabled {
  opacity: 0.65;
}
@media (max-width: 850px) {
  .loadout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  aside {
    position: static;
    max-height: none;
    grid-column: 1/-1;
  }
  .partner-art {
    display: none;
  }
}
@media (max-width: 530px) {
  .loadout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

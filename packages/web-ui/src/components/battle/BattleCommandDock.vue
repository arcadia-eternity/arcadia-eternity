<script lang="ts">
export interface CommandTab {
  id: string
  label: string
  icon: InstanceType<typeof BattleGlyph>['$props']['name']
  actionLabel?: string
}
</script>
<script setup lang="ts">
import {
  type skillId,
  type petId,
  type SkillMessage,
  type PetMessage,
  type AttributeModifierInfo,
} from '@arcadia-eternity/const'
import BattleSkinToggle from './BattleSkinToggle.vue'
import BattleTeamStrip from './BattleTeamStrip.vue'
import BattleGlyph from './BattleGlyph.vue'
import SkillButton from './SkillButton.vue'
import PetButton from './PetButton.vue'
import BattleLogPanel from './BattleLogPanel.vue'
import { useBattleViewStore } from '@/stores/battleView'
import GameSettings from './GameSettings.vue'
import i18next from 'i18next'
import { computed, ref, watch } from 'vue'
const props = defineProps<{
  portrait?: boolean
  hideSkins?: boolean
  opponents?: PetMessage[]
  allyAlive?: number
  enemyAlive?: number
  allyActive?: string[]
  enemyActive?: string[]
  actingPet?: PetMessage
  replacing?: boolean
  fullscreen?: boolean
  fullscreenSupported?: boolean
  tabs?: readonly CommandTab[]
  panel: 'skills' | 'pets'
  switchPreview?: { name: string; rage?: number }
  skills: SkillMessage[]
  pets: PetMessage[]
  waiting: boolean
  spectator: boolean
  training: boolean
  canWait: boolean
  canSurrender: boolean
  skillAvailable: (id: skillId) => boolean
  petSelectable: (id: petId) => boolean
  modifier: (skill: SkillMessage, attribute: string) => AttributeModifierInfo<number> | undefined
  effectiveness: (skill: SkillMessage) => number
}>()
const emit = defineEmits<{
  panel: [value: 'skills' | 'pets']
  skill: [id: string]
  pet: [id: string]
  wait: []
  surrender: []
  training: []
  fullscreen: []
  exit: []
}>()
const opponentsOpen = ref(false)
watch(
  () => [props.portrait, props.panel, props.waiting],
  () => {
    opponentsOpen.value = false
  },
)
const extra = ref<string>()
const visiblePreview = computed(() =>
  !opponentsOpen.value && !extra.value && props.panel === 'skills' ? props.switchPreview : undefined,
)
const actorLabel = computed(() => {
  if (props.spectator || !props.actingPet || visiblePreview.value) return ''
  const label = props.tabs?.find(tab => tab.id === extra.value)?.actionLabel
  if (label) return label
  return `${props.replacing ? '补位' : '行动'} · ${props.actingPet.name}`
})
function close() {
  opponentsOpen.value = false
  extra.value = undefined
}
function showOpponents() {
  extra.value = undefined
  opponentsOpen.value = true
}
function showExtra(tab: string) {
  opponentsOpen.value = false
  extra.value = tab
}
function select(panel: 'skills' | 'pets') {
  close()
  emit('panel', panel)
}
watch(
  () => [props.waiting, props.spectator, props.tabs],
  () => {
    if (props.waiting || props.spectator || !props.tabs?.some(tab => tab.id === extra.value)) close()
  },
)
const view = useBattleViewStore()
</script>
<template>
  <section
    class="battle-dock"
    :class="{
      'battle-dock--five-skills': !spectator && !opponentsOpen && !extra && panel === 'skills' && skills.length === 5,
    }"
    data-testid="battle-command-dock"
  >
    <div class="battle-dock__toolbar">
      <div class="battle-dock__tabs" v-if="!spectator">
        <button
          class="battle-control"
          :aria-pressed="!extra && !opponentsOpen && panel === 'skills'"
          :disabled="replacing"
          @click="select('skills')"
        >
          <BattleGlyph v-if="!portrait" name="fight" />{{ i18next.t('fight', { ns: 'battle' }) }}
        </button>
        <button
          :aria-label="i18next.t('switch', { ns: 'battle' })"
          class="battle-control"
          :aria-pressed="!extra && !opponentsOpen && panel === 'pets'"
          @click="select('pets')"
        >
          <BattleGlyph v-if="!portrait" name="switch" />{{ i18next.t('switch', { ns: 'battle' }) }}
          <BattleTeamStrip v-if="portrait" :team="pets" :alive="allyAlive" :active="allyActive" />
        </button>
        <button
          v-if="portrait && opponents"
          aria-label="对方精灵"
          class="battle-control"
          :aria-pressed="opponentsOpen"
          @click="showOpponents"
        >
          对方精灵<BattleTeamStrip :team="opponents" :alive="enemyAlive" :active="enemyActive" />
        </button>
        <button
          v-for="tab in tabs"
          :key="tab.id"
          :class="{ 'dock-capture': tab.icon === 'capsule' }"
          class="battle-control"
          :aria-pressed="extra === tab.id"
          :disabled="waiting"
          @click="showExtra(tab.id)"
        >
          <BattleGlyph :name="tab.icon" />{{ tab.label }}
        </button>
        <span v-if="visiblePreview" class="battle-dock__waiting" role="status">
          {{ visiblePreview.name }} ·
          {{ visiblePreview.rage === undefined ? '怒气待结算' : `预计 ${visiblePreview.rage} 怒气` }}
        </span>
        <span v-else-if="!portrait && actorLabel" class="battle-dock__waiting battle-actor" role="status">
          {{ actorLabel }}
        </span>
        <span v-else-if="waiting || !portrait" class="battle-dock__waiting" role="status">{{
          waiting ? '已提交 · 等待对手' : '选择下一步行动'
        }}</span>
      </div>
      <span v-else-if="waiting || !portrait" class="battle-dock__waiting">观战模式</span>
      <div class="battle-dock__tools">
        <button
          class="battle-control battle-control--icon dock-log"
          title="战斗日志"
          aria-label="战斗日志"
          aria-haspopup="dialog"
          :aria-expanded="view.showLogDetail"
          @click="view.openLogDetail()"
        >
          <BattleGlyph name="log" />
        </button>
        <BattleSkinToggle v-if="!hideSkins && !portrait" />
        <GameSettings><BattleSkinToggle v-if="portrait && !hideSkins" /></GameSettings>
        <button
          v-if="training"
          class="battle-control battle-control--icon dock-training"
          aria-label="训练"
          title="训练"
          @click="$emit('training')"
        >
          <BattleGlyph name="training" />
        </button>
        <button
          v-if="fullscreenSupported"
          class="battle-control battle-control--icon dock-fullscreen"
          title="全屏"
          :aria-label="portrait ? (fullscreen ? '退出全屏' : '进入全屏') : '全屏'"
          @click="$emit('fullscreen')"
        >
          <BattleGlyph name="fullscreen" />
        </button>
      </div>
    </div>
    <div class="battle-dock__log">
      <BattleLogPanel :compact="portrait" />
      <span v-if="portrait && actorLabel" class="battle-actor" role="status">{{ actorLabel }}</span>
    </div>
    <div class="battle-dock__commands">
      <slot v-if="extra && !spectator" name="extra" :tab="extra" :close="close" />
      <div v-show="!extra && !opponentsOpen && panel === 'skills' && !spectator" class="battle-dock__skills">
        <SkillButton
          v-for="skill in skills"
          :key="skill.id"
          :skill="skill"
          :disabled="
            waiting ||
            !skillAvailable(skill.id) ||
            (switchPreview?.rage !== undefined && skill.rage > switchPreview.rage)
          "
          :power-modifier-info="modifier(skill, 'power')"
          :accuracy-modifier-info="modifier(skill, 'accuracy')"
          :rage-modifier-info="modifier(skill, 'rage')"
          :type-effectiveness="effectiveness(skill)"
          @click="$emit('skill', skill.id)"
        />
      </div>
      <div v-show="!extra && (opponentsOpen || panel === 'pets') && !spectator" class="battle-dock__pets">
        <PetButton
          v-for="pet in opponentsOpen ? opponents : pets"
          :key="pet.id"
          :pet="pet"
          position="bottom"
          :is-active="(portrait || !!actingPet) && !!(opponentsOpen ? enemyActive : allyActive)?.includes(pet.id)"
          :compact="portrait"
          :disabled="opponentsOpen || !petSelectable(pet.id) || waiting"
          @click="$emit('pet', pet.id)"
        />
      </div>
      <slot v-if="spectator" name="spectator">
        <div class="battle-dock__spectator">
          <BattleGlyph name="shield" /><span>正在观看对战</span>
          <button class="battle-control" @click="$emit('exit')">退出观战</button>
        </div>
      </slot>
    </div>
    <div v-if="!spectator" class="battle-dock__actions command-actions">
      <button
        class="battle-control"
        data-testid="do-nothing-button"
        :disabled="!canWait || waiting"
        @click="$emit('wait')"
      >
        <BattleGlyph name="wait" />{{ i18next.t('do-nothing', { ns: 'battle' }) }}
      </button>
      <button
        class="battle-control battle-control--danger"
        data-testid="surrender-button"
        :disabled="!canSurrender"
        @click="$emit('surrender')"
      >
        <BattleGlyph name="flag" />{{ i18next.t('surrunder', { ns: 'battle' }) }}
      </button>
    </div>
  </section>
</template>

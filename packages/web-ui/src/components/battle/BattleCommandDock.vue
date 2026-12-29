<script setup lang="ts">
import { useCommandDock, type CommandProps, type CommandEvents } from './commandDock'
import BattleSkinToggle from './BattleSkinToggle.vue'
import BattleTeamStrip from './BattleTeamStrip.vue'
import BattleGlyph from './BattleGlyph.vue'
import SkillButton from './SkillButton.vue'
import PetButton from './PetButton.vue'
import BattleLogPanel from './BattleLogPanel.vue'
import { useBattleViewStore } from '@/stores/battleView'
import GameSettings from './GameSettings.vue'
import i18next from 'i18next'
import { computed } from 'vue'
const props = defineProps<CommandProps>()
const emit = defineEmits<CommandEvents>()
const capture = computed(() => props.tabs?.find(tab => tab.id === 'capture'))
const extraTabs = computed(() => props.tabs?.filter(tab => tab.id !== 'capture'))
const classic = computed(
  () => !props.portrait && !props.spectator && !extraTabs.value?.length && props.skills.length <= 5,
)
const { disabled, locked, canSwitch } = useCommandDock(props)
const opponentsOpen = computed(() => props.panel === 'opponents')
const extra = computed(() => props.tabs?.find(tab => tab.id === props.panel))
const visiblePreview = computed(() => (props.panel === 'skills' ? props.switchPreview : undefined))
const actorLabel = computed(() => {
  if (props.spectator || !props.actingPet || visiblePreview.value) return ''
  const label = extra.value?.actionLabel
  if (label) return label
  return `${props.replacing ? '补位' : '行动'} · ${props.actingPet.name}`
})
function close() {
  emit('panel')
}
const view = useBattleViewStore()
</script>
<template>
  <section
    class="battle-dock"
    :class="{
      'battle-dock--classic': classic,
      'battle-dock--five-skills': !spectator && panel === 'skills' && skills.length === 5,
    }"
    data-testid="battle-command-dock"
  >
    <div class="battle-dock__toolbar">
      <div class="battle-dock__tabs" v-if="!spectator">
        <button
          class="battle-control"
          :aria-label="i18next.t('switch', { ns: 'battle' })"
          :aria-pressed="panel === 'pets'"
          @click="emit('panel', 'pets')"
        >
          精灵
          <BattleTeamStrip v-if="portrait" :team="pets" :alive="allyAlive" :active="allyActive" />
        </button>
        <button
          v-if="capture"
          class="battle-control dock-capture"
          :aria-pressed="panel === 'capture'"
          :disabled="capture.disabled || disabled('capture')"
          @click="emit('panel', 'capture')"
        >
          捕捉
        </button>
        <button
          v-if="portrait && opponents"
          aria-label="对方精灵"
          class="battle-control"
          :aria-pressed="opponentsOpen"
          @click="emit('panel', 'opponents')"
        >
          对方精灵<BattleTeamStrip :team="opponents" :alive="enemyAlive" :active="enemyActive" />
        </button>
        <button
          v-for="tab in extraTabs"
          :key="tab.id"
          class="battle-control"
          :aria-pressed="panel === tab.id"
          :disabled="tab.disabled || disabled(tab.id)"
          @click="emit('panel', tab.id)"
        >
          <BattleGlyph :name="tab.icon" />{{ tab.label }}
        </button>
        <span v-if="opponentsOpen" class="battle-dock__waiting" role="status">对方精灵</span>
        <span v-else-if="visiblePreview" class="battle-dock__waiting" role="status">
          {{ visiblePreview.name }} ·
          {{ visiblePreview.rage === undefined ? '怒气待结算' : `预计 ${visiblePreview.rage} 怒气` }}
        </span>
        <span v-else-if="!portrait && actorLabel" class="battle-dock__waiting battle-actor" role="status">
          {{ actorLabel }}
        </span>
        <span v-else-if="waiting || (!portrait && !classic)" class="battle-dock__waiting" role="status">{{
          waiting ? '已提交 · 等待对手' : '选择下一步行动'
        }}</span>
      </div>
      <span v-else-if="waiting || !portrait" class="battle-dock__waiting">观战模式</span>
      <div class="battle-dock__tools">
        <button
          v-if="!spectator"
          class="battle-control battle-control--icon dock-fight"
          :title="i18next.t('fight', { ns: 'battle' })"
          :aria-label="i18next.t('fight', { ns: 'battle' })"
          :aria-pressed="panel === 'skills'"
          :disabled="disabled('skills')"
          @click="emit('panel', 'skills')"
        >
          <BattleGlyph name="fight" />
        </button>
        <button
          v-else-if="portrait"
          class="battle-control battle-control--icon dock-log"
          title="战斗日志"
          aria-label="战斗日志"
          aria-haspopup="dialog"
          :aria-expanded="view.showLogDetail"
          @click="view.openLogDetail()"
        >
          <BattleGlyph name="log" />
        </button>
        <BattleSkinToggle v-if="!hideSkins && !portrait && !classic" />
        <GameSettings><BattleSkinToggle v-if="(portrait || classic) && !hideSkins" /></GameSettings>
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
      <slot v-if="extra && !spectator" name="extra" :tab="extra.id" :close="close" />
      <div v-show="panel === 'skills' && !spectator" class="battle-dock__skills">
        <SkillButton
          v-for="skill in skills"
          :key="skill.id"
          :skill="skill"
          :disabled="locked(skill)"
          :power-modifier-info="modifier(skill, 'power')"
          :accuracy-modifier-info="modifier(skill, 'accuracy')"
          :rage-modifier-info="modifier(skill, 'rage')"
          :type-effectiveness="effectiveness(skill)"
          @click="$emit('skill', skill.id)"
        />
      </div>
      <div v-show="(opponentsOpen || panel === 'pets') && !spectator" class="battle-dock__pets">
        <PetButton
          v-for="pet in opponentsOpen ? opponents : pets"
          :key="pet.id"
          :pet="pet"
          position="bottom"
          :opponent="opponentsOpen"
          :is-active="(opponentsOpen ? enemyActive : allyActive)?.includes(pet.id)"
          :compact="portrait"
          :disabled="!canSwitch(panel, pet.id)"
          @click="$emit('pet', pet.id)"
        />
      </div>
      <div v-if="spectator" class="battle-dock__spectator">
        <BattleGlyph name="shield" /><span>正在观看对战</span
        ><button class="battle-control" @click="$emit('exit')">退出观战</button>
      </div>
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

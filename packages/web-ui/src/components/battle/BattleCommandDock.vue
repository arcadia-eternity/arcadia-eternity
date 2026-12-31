<script setup lang="ts">
import { useCommandDock, type CommandProps, type CommandEvents } from './commandDock'
import BattleSkinToggle from './BattleSkinToggle.vue'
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
const extraTabs = computed(() => props.tabs?.filter(tab => tab.id !== 'capture'))
const classic = computed(() => !props.spectator && !extraTabs.value?.length && props.skills.length <= 5)
const { teams, disabled, selectPanel, canSwitch, extra, previewLabel, actorLabel, waitingLabel, skillButtons } =
  useCommandDock(props, emit)
const opponentsOpen = computed(() => props.panel === 'opponents')
const team = computed(() => (opponentsOpen.value ? teams.value.opponents : teams.value.pets))
const view = useBattleViewStore()
</script>
<template>
  <section
    class="battle-dock"
    :class="{
      'battle-dock--classic': classic,
    }"
    data-testid="battle-command-dock"
  >
    <div class="battle-dock__toolbar">
      <div class="battle-dock__tabs" v-if="!spectator">
        <button
          class="battle-control seer-glass-surface"
          :aria-label="i18next.t('switch', { ns: 'battle' })"
          :aria-pressed="panel === 'pets'"
          @click="selectPanel('pets')"
        >
          精灵
        </button>
        <button
          class="battle-control seer-glass-surface dock-capture"
          :aria-pressed="panel === 'capture'"
          :disabled="disabled('capture')"
          @click="selectPanel('capture')"
        >
          捕捉
        </button>
        <button
          v-for="tab in extraTabs"
          :key="tab.id"
          class="battle-control seer-glass-surface"
          :aria-pressed="panel === tab.id"
          :disabled="disabled(tab.id)"
          @click="selectPanel(tab.id)"
        >
          <BattleGlyph :name="tab.icon" />{{ tab.label }}
        </button>
        <span v-if="opponentsOpen" class="battle-dock__waiting" role="status">对方精灵</span>
        <span v-else-if="previewLabel" class="battle-dock__waiting" role="status">{{ previewLabel }}</span>
        <span v-else-if="actorLabel" class="battle-dock__waiting battle-actor" role="status">
          {{ actorLabel }}
        </span>
        <span v-else-if="waiting || !classic" class="battle-dock__waiting" role="status">{{
          waitingLabel || '选择下一步行动'
        }}</span>
      </div>
      <span v-else-if="waiting || !portrait" class="battle-dock__waiting">观战模式</span>
      <div class="battle-dock__tools">
        <button
          v-if="!spectator"
          class="battle-control seer-glass-surface battle-control--icon dock-fight"
          :title="i18next.t('fight', { ns: 'battle' })"
          :aria-label="i18next.t('fight', { ns: 'battle' })"
          :aria-pressed="panel === 'skills'"
          :disabled="disabled('skills')"
          @click="selectPanel('skills')"
        >
          <BattleGlyph name="fight" />
        </button>
        <button
          v-else-if="portrait"
          class="battle-control seer-glass-surface battle-control--icon dock-log"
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
          class="battle-control seer-glass-surface battle-control--icon dock-training"
          aria-label="训练"
          title="训练"
          @click="$emit('training')"
        >
          <BattleGlyph name="training" />
        </button>
        <button
          v-if="fullscreenSupported"
          class="battle-control seer-glass-surface battle-control--icon dock-fullscreen"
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
    </div>
    <div class="battle-dock__commands">
      <slot v-if="spectator" name="spectator">
        <div class="battle-dock__spectator">
          <BattleGlyph name="shield" /><span>正在观看对战</span
          ><button class="battle-control seer-glass-surface" @click="$emit('exit')">退出观战</button>
        </div>
      </slot>
      <template v-else>
        <slot v-if="extra" name="extra" :tab="extra.id" :close="selectPanel" />
        <div v-show="panel === 'skills'" class="battle-dock__skills">
          <SkillButton
            v-for="button in skillButtons"
            :key="button.skill.id"
            v-bind="button"
            @click="$emit('skill', $event)"
          />
        </div>
        <div v-show="opponentsOpen || panel === 'pets'" class="battle-dock__pets">
          <PetButton
            v-for="pet in team.members"
            :key="pet.id"
            :pet="pet"
            position="bottom"
            :opponent="opponentsOpen"
            :is-active="team.active?.includes(pet.id)"
            :disabled="!canSwitch(panel, pet.id)"
            @click="$emit('pet', pet.id)"
          />
        </div>
      </template>
    </div>
    <div v-if="!spectator" class="battle-dock__actions">
      <button
        class="battle-control seer-glass-surface"
        data-testid="do-nothing-button"
        :disabled="!canWait"
        @click="$emit('wait')"
      >
        <BattleGlyph name="wait" />{{ i18next.t('do-nothing', { ns: 'battle' }) }}
      </button>
      <button
        class="battle-control seer-glass-surface battle-control--danger"
        data-testid="surrender-button"
        :disabled="!canSurrender"
        @click="$emit('surrender')"
      >
        <BattleGlyph name="flag" />{{ i18next.t('surrunder', { ns: 'battle' }) }}
      </button>
    </div>
  </section>
</template>

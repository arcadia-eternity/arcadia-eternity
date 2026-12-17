<script lang="ts">
export interface CommandTab {
  id: string
  label: string
  icon: InstanceType<typeof BattleGlyph>['$props']['name']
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
import { showSkins } from '@/services/skins'
import BattleGlyph from './BattleGlyph.vue'
import SkillButton from './SkillButton.vue'
import PetButton from './PetButton.vue'
import BattleLogPanel from './BattleLogPanel.vue'
import { useBattleViewStore } from '@/stores/battleView'
import { useGameSettingStore } from '@/stores/gameSetting'
import i18next from 'i18next'
import { ref, watch } from 'vue'
const props = defineProps<{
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
const extra = ref<string>()
function close() {
  extra.value = undefined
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
const settings = useGameSettingStore()
</script>
<template>
  <section class="battle-dock" data-testid="battle-command-dock">
    <div class="battle-dock__toolbar">
      <div class="battle-dock__tabs" v-if="!spectator">
        <button class="battle-control" :aria-pressed="!extra && panel === 'skills'" @click="select('skills')">
          <BattleGlyph name="fight" />{{ i18next.t('fight', { ns: 'battle' }) }}
        </button>
        <button class="battle-control" :aria-pressed="!extra && panel === 'pets'" @click="select('pets')">
          <BattleGlyph name="switch" />{{ i18next.t('switch', { ns: 'battle' }) }}
        </button>
        <button
          v-for="tab in tabs"
          :key="tab.id"
          class="battle-control"
          :aria-pressed="extra === tab.id"
          :disabled="waiting"
          @click="extra = tab.id"
        >
          <BattleGlyph :name="tab.icon" />{{ tab.label }}
        </button>
        <span v-if="!extra && switchPreview && panel === 'skills'" class="battle-dock__waiting" role="status">
          {{ switchPreview.name }} ·
          {{ switchPreview.rage === undefined ? '怒气待结算' : `预计 ${switchPreview.rage} 怒气` }}
        </span>
        <span v-else class="battle-dock__waiting" role="status">{{
          waiting ? '已提交 · 等待对手' : '选择下一步行动'
        }}</span>
      </div>
      <span v-else class="battle-dock__waiting">观战模式</span>
      <div class="battle-dock__tools">
        <button
          class="battle-control battle-control--icon"
          title="战斗日志"
          aria-label="战斗日志"
          aria-haspopup="dialog"
          :aria-expanded="view.showLogDetail"
          @click="view.openLogDetail()"
        >
          <BattleGlyph name="log" />
        </button>
        <label class="battle-motion"><input type="checkbox" v-model="showSkins" />皮肤</label>
        <label class="battle-motion">
          <span class="sr-only">精灵表现</span>
          <select v-model="settings.battleRenderer" aria-label="精灵表现">
            <option value="swf">动态模型</option>
            <option value="image">纯图片战斗</option>
          </select>
        </label>
        <label class="battle-motion"
          ><BattleGlyph name="motion" /><span class="sr-only">动效模式</span
          ><select v-model="settings.battleMotion" aria-label="动效模式">
            <option value="standard">标准动效</option>
            <option value="simple">简化动效</option>
            <option value="reduced">减少动态</option>
          </select></label
        >
        <button
          v-if="training"
          class="battle-control battle-control--icon"
          aria-label="训练"
          title="训练"
          @click="$emit('training')"
        >
          <BattleGlyph name="training" />
        </button>
        <button class="battle-control battle-control--icon" title="全屏" aria-label="全屏" @click="$emit('fullscreen')">
          <BattleGlyph name="fullscreen" />
        </button>
      </div>
    </div>
    <div class="battle-dock__log"><BattleLogPanel /></div>
    <div class="battle-dock__commands">
      <slot v-if="extra && !spectator" name="extra" :tab="extra" :close="close" />
      <div v-show="!extra && panel === 'skills' && !spectator" class="battle-dock__skills">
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
      <div v-show="!extra && panel === 'pets' && !spectator" class="battle-dock__pets">
        <PetButton
          v-for="pet in pets"
          :key="pet.id"
          :pet="pet"
          position="bottom"
          :disabled="!petSelectable(pet.id) || waiting"
          @click="$emit('pet', pet.id)"
        />
      </div>
      <div v-if="spectator" class="battle-dock__spectator">
        <BattleGlyph name="shield" /><span>正在观看对战</span
        ><button class="battle-control" @click="$emit('exit')">退出观战</button>
      </div>
    </div>
    <div v-if="!spectator" class="battle-dock__actions">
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

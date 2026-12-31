<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerDialog from '@/components/SeerDialog.vue'
import SeerRange from '@/components/SeerRange.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import { swfQualityOptions } from '@/services/swf/quality'
import DebugExport from '@/components/DebugExport.vue'

import { distribution } from '@/services/mediaDistribution'
import { natureTranslation } from '@/i18n/environment'
import { inject, ref } from 'vue'
import { Setting } from '@element-plus/icons-vue'
import { switchSettingsKey, useGameSettingStore } from '@/stores/gameSetting'
import { useVolumeControls } from '@/composition/mediaVolume'

const staticRenderer = distribution.staticRenderer
const settings = useGameSettingStore()
const open = ref(false)
const switches = inject(switchSettingsKey, undefined)
const audio = useVolumeControls(settings)
const channels = [
  { label: '音乐', mute: 'musicMute', volume: 'musicVolume' },
  { label: '音效', mute: 'soundMute', volume: 'soundVolume' },
] as const
function show() {
  open.value = true
}
</script>
<template>
  <slot name="trigger" :show="show">
    <SeerButton
      variant="glass"
      class="gear"
      aria-label="游戏设置"
      title="游戏设置"
      aria-haspopup="dialog"
      @click="show"
    >
      <Setting aria-hidden="true" />
    </SeerButton>
  </slot>
  <SeerDialog v-if="open" title="游戏设置" close-label="关闭设置" class="preferences" @close="open = false">
    <div class="sheet">
      <div class="sound seer-inset seer-scan">
        <label class="seer-field master"
          >全部静音<input type="checkbox" class="seer-switch" v-model="settings.mute"
        /></label>
        <div v-for="channel in channels" :key="channel.volume">
          <div class="seer-field">
            <span
              >{{ channel.label }} <output v-if="audio.adjustable">{{ settings[channel.volume] }}%</output></span
            >
            <label class="mute"
              >静音<input
                class="seer-switch"
                type="checkbox"
                :aria-label="channel.label + '静音'"
                v-model="audio[channel.mute]"
            /></label>
          </div>
          <SeerRange v-if="audio.adjustable" v-model="settings[channel.volume]" :aria-label="channel.label + '音量'" />
        </div>
      </div>
      <div class="options">
        <slot />
        <fieldset v-if="switches" class="seer-inset">
          <legend>单打规则 · 下一场生效</legend>
          <label class="seer-field"
            >击破奖励换宠<input type="checkbox" class="seer-switch" v-model="switches.allowFaintSwitch"
          /></label>
          <label class="seer-field"
            >击破后换宠时选招<input type="checkbox" class="seer-switch" v-model="switches.simultaneousSwitchSkills"
          /></label>
        </fieldset>
        <label class="seer-field"
          >性格译名<SeerSelect v-model="natureTranslation">
            <option value="seer2">赛尔号 2</option>
            <option value="pokemon">宝可梦</option>
          </SeerSelect>
        </label>
        <label v-if="!staticRenderer" class="seer-field">
          精灵表现<SeerSelect v-model="settings.battleRenderer">
            <option value="swf">动态模型</option>
            <option value="image">纯图片战斗</option>
          </SeerSelect>
        </label>
        <label v-if="!staticRenderer && settings.battleRenderer === 'swf'" class="seer-field">
          渲染分辨率<SeerSelect v-model="settings.swfQuality">
            <option v-for="(label, mode) in swfQualityOptions" :key="mode" :value="mode">{{ label }}</option>
          </SeerSelect>
        </label>
        <label class="seer-field">
          动效模式<SeerSelect v-model="settings.battleMotion">
            <option value="standard">标准动效</option>
            <option value="simple">简化动效</option>
            <option value="reduced">减少动态</option>
          </SeerSelect>
        </label>
      </div>
      <DebugExport />
    </div>
  </SeerDialog>
</template>
<style scoped>
.battle-theme button.gear {
  display: inline-grid;
  place-items: center;
  font: inherit;
  width: 44px;
  height: 44px;
  padding: 0;
  cursor: pointer;
}
.gear svg {
  width: 23px;
  height: 23px;
}
.preferences {
  --seer-dialog-width: 382px;
}
.sheet {
  display: grid;
  gap: 12px;
}
.sound {
  padding: 2px 12px 6px;
  --seer-scan-ink: #37c9f509;
}
.master {
  border-bottom: 1px solid var(--seer-rule);
  min-height: 44px;
}
.master,
.sound output {
  color: var(--seer-light);
}
.sound output {
  font-variant-numeric: tabular-nums;
  margin-left: 6px;
}
.mute {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--seer-sub);
  cursor: pointer;
}
.options {
  padding-inline: 10px;
}
.options :deep(.skin-toggle) {
  display: flex;
  justify-content: space-between;
  font-size: 15px;
}
.options .seer-select {
  width: min(56%, 150px);
  min-height: 35px;
}
</style>

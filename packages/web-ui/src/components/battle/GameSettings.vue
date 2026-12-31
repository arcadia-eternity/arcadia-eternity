<script setup lang="ts">
import { swfQualityOptions } from '@/services/swf/quality'
import DebugExport from '@/components/DebugExport.vue'

import { distribution } from '@/services/mediaDistribution'
import { natureTranslation } from '@/i18n/environment'
import { inject, ref } from 'vue'
import { Setting, Close } from '@element-plus/icons-vue'
import { switchSettingsKey, useGameSettingStore } from '@/stores/gameSetting'
import { useVolumeControls } from '@/composition/mediaVolume'

const staticRenderer = distribution.staticRenderer
const settings = useGameSettingStore()
const switches = inject(switchSettingsKey, undefined)
const audio = useVolumeControls(settings)
const dialog = ref<HTMLDialogElement>()
const channels = [
  { label: '音乐', mute: 'musicMute', volume: 'musicVolume' },
  { label: '音效', mute: 'soundMute', volume: 'soundVolume' },
] as const
</script>
<template>
  <button
    type="button"
    class="gear"
    aria-label="游戏设置"
    title="游戏设置"
    aria-haspopup="dialog"
    @click="dialog?.showModal()"
  >
    <Setting aria-hidden="true" />
  </button>
  <dialog ref="dialog" aria-label="游戏设置" class="preferences" @click.self="dialog?.close()" @keydown.stop>
    <div class="sheet">
      <div class="row">
        <strong>游戏设置</strong>
        <button type="button" class="gear" aria-label="关闭设置" @click="dialog?.close()"><Close /></button>
      </div>
      <slot />
      <fieldset v-if="switches" class="switch-settings">
        <legend>单打规则 · 下一场生效</legend>
        <label>击破奖励换宠<input type="checkbox" v-model="switches.allowFaintSwitch" /></label>
        <label>击破后换宠时选招<input type="checkbox" v-model="switches.simultaneousSwitchSkills" /></label>
      </fieldset>
      <label class="row">全部静音<input type="checkbox" v-model="settings.mute" /></label>
      <div v-for="channel in channels" :key="channel.volume">
        <div class="row">
          <span
            >{{ channel.label }}<template v-if="audio.adjustable"> · {{ settings[channel.volume] }}%</template></span
          >
          <label
            >静音<input type="checkbox" :aria-label="channel.label + '静音'" v-model="audio[channel.mute]"
          /></label>
        </div>
        <input
          v-if="audio.adjustable"
          type="range"
          min="0"
          max="100"
          :aria-label="channel.label + '音量'"
          v-model.number="settings[channel.volume]"
        />
      </div>
      <label class="row"
        >性格译名<select v-model="natureTranslation">
          <option value="seer2">赛尔号 2</option>
          <option value="pokemon">宝可梦</option>
        </select></label
      >
      <label v-if="!staticRenderer" class="row">
        精灵表现<select v-model="settings.battleRenderer">
          <option value="swf">动态模型</option>
          <option value="image">纯图片战斗</option>
        </select></label
      >
      <label v-if="!staticRenderer && settings.battleRenderer === 'swf'" class="row">
        渲染分辨率<select v-model="settings.swfQuality">
          <option v-for="(label, mode) in swfQualityOptions" :key="mode" :value="mode">{{ label }}</option>
        </select>
      </label>
      <label class="row"
        >动效模式<select v-model="settings.battleMotion">
          <option value="standard">标准动效</option>
          <option value="simple">简化动效</option>
          <option value="reduced">减少动态</option>
        </select></label
      >
      <DebugExport />
    </div>
  </dialog>
</template>
<style scoped>
.battle-theme button.gear {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  background: #091c36ed;
  color: white;
  border: 1px solid #81a8c8;
  border-radius: 9px;
  cursor: pointer;
}
.gear svg {
  width: 23px;
  height: 23px;
}
.preferences {
  margin: auto;
  padding: 0;
  width: min(360px, 92vw);
  max-height: 92dvh;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid #81a8c8;
  background: linear-gradient(#183451, #091c36);
  color: white;
  font: 600 16px/1.4 system-ui;
  text-align: left;
  accent-color: #6de3dc;
}
.preferences::backdrop {
  background: #020e20a8;
}
.sheet {
  display: grid;
  gap: 8px;
  padding: 16px 20px 20px;
}
.sheet .row,
.sheet label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 40px;
}
.sheet strong {
  font-size: 20px;
}
.switch-settings {
  margin: 0;
  padding: 0 0 8px;
  border: 0;
  border-bottom: 1px solid #81a8c855;
}
.switch-settings legend {
  padding: 0;
  color: #a9c9df;
  font-size: 14px;
}
.sheet input[type='range'] {
  width: 100%;
  height: 30px;
  display: block;
}
.sheet input[type='checkbox'] {
  width: 20px;
  height: 20px;
  margin: 0;
}
.sheet select {
  background: #102338;
  color: white;
  border: 1px solid #81a8c8;
  border-radius: 8px;
  padding: 8px;
  min-height: 44px;
}
</style>

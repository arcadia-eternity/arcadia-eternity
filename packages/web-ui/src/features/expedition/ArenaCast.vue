<script setup lang="ts">
import { computed } from 'vue'
import ArenaBall from './ArenaBall.vue'

const props = defineProps<{ match: string; skill: string; blue: boolean }>()
const lines: Record<string, Record<string, string>> = {
  s1: { skill_leishentianmingshan: '我要秒杀你！' },
  s2: { skill_touxiang: '我投降。' },
  s3: { skill_zhitouzi: '借个骰盅！' },
  s4: { skill_tizhongbaozhang: '+100 kg' },
  s7: {
    skill_shengbo: 'Music！',
    skill_jiasu: '左，右！',
    skill_lianxuchouda: '哒哒哒！',
    skill_quanlichongzhuang: '看肩！',
  },
  s10: { skill_yaoling: '叮铃！' },
}
const line = computed(() => lines[props.match]?.[props.skill])
</script>

<template>
  <div v-if="line || (match === 's7' && skill === 'skill_leiguangqiu')" class="act" :class="{ blue }">
    <b v-if="line">{{ line }}</b>
    <ArenaBall v-else />
  </div>
</template>
<style scoped>
.act {
  position: absolute;
  inset: 0;
  z-index: 12;
  pointer-events: none;
}
.act.blue {
  transform: scaleX(-1);
}
.act b {
  position: absolute;
  left: 30%;
  top: 30%;
  border-radius: 45% 48%;
  border: 5px solid #412012;
  padding: 12px 26px;
  background: #fff4cf;
  color: #793116;
  font-size: 42px;
  font-style: italic;
  box-shadow: 4px 6px 0 #412012;
}
.act.blue b {
  transform: scaleX(-1);
}
.act svg {
  position: absolute;
  left: 38%;
  bottom: 39%;
  width: 86px;
  filter: drop-shadow(2px 3px 2px #3b140b66);
}
</style>

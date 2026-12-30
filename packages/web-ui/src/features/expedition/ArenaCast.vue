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
    skill_quanlichongzhuang: '看肩！',
  },
  s10: { skill_yaoling: '叮铃！' },
  s16: { skill_zhunbeidongzuo: '活动一下肘关节。', skill_xiagouquan: '看肘！' },
  s17: {
    skill_zuli: '前方有山！',
    skill_rejiasu: '收到，正在加速。',
    skill_feikongluoxuanzhan: '哼，想逃？闪电旋风劈！',
    skill_jiancipifu: '我明白了。',
  },
  s18: {
    skill_youzhengbianma: '2009.07.16',
    skill_guoshixinjian: '贾君鹏，你妈妈喊你——',
    skill_jiajixinjian: '现在。',
  },
  s19: { skill_tizhongbaozhang: '+100 kg' },
}
const line = computed(() => lines[props.match]?.[props.skill])
const shot = computed(() => props.match === 's16' && props.skill === 'skill_danhansanfen')
</script>

<template>
  <div v-if="line || shot || (match === 's7' && skill === 'skill_leiguangqiu')" class="act" :class="{ blue }">
    <b v-if="line" :class="{ letter: match === 's18' }">{{ line }}</b>
    <ArenaBall v-else :class="{ shot }" />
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
.act b.letter {
  border-radius: 6px;
  border: 6px dashed #974d31;
  background: #fff5d8;
  font-style: normal;
  letter-spacing: 0.06em;
}
@media (prefers-reduced-motion: no-preference) {
  .act svg.shot {
    animation: arc 0.65s linear both;
  }
}
@keyframes arc {
  0% {
    transform: translate(-100px, 0);
  }
  25% {
    transform: translate(45px, -170px) rotate(120deg);
  }
  50% {
    transform: translate(190px, -228px) rotate(240deg);
  }
  75% {
    transform: translate(335px, -170px) rotate(360deg);
  }
  100% {
    transform: translate(480px, 0) rotate(480deg);
  }
}
.act svg {
  position: absolute;
  left: 38%;
  bottom: 39%;
  width: 86px;
  filter: drop-shadow(2px 3px 2px #3b140b66);
}
</style>

<script setup lang="ts">
defineProps<{ movie?: boolean }>()
</script>
<template>
  <img class="thunder-shout" :class="{ movie }" src="./thunder-shout.png" alt="我要秒杀你！" />
</template>
<style scoped>
.thunder-shout {
  position: absolute;
  /* 1042.swf shapes 319 and 321 share lettering 320. Each half is one frame. */
  width: 340px;
  height: 204px;
  object-fit: cover;
  object-position: center top;
  right: 32%;
  top: 24%;
  z-index: 11;
  pointer-events: none;
  transform-origin: 95% 72%;
  animation: pop 120ms steps(3, end) both;
}
.movie {
  /* Ray lifts his head above the idle portrait while charging. */
  top: 18%;
  /* At 25 fps the callout occupies frames 39–70, growing over the first four. */
  visibility: hidden;
  animation:
    show-shout 1280ms 1520ms linear,
    pop 120ms 1520ms steps(3, end) both,
    initial-flash 80ms 1600ms steps(1, end),
    spark 120ms 1760ms steps(1, end) 9;
}
@keyframes show-shout {
  from,
  to {
    visibility: visible;
  }
}
@keyframes pop {
  from {
    transform: scale(0.17);
  }
  to {
    transform: scale(1);
  }
}
@keyframes initial-flash {
  from,
  to {
    object-position: center bottom;
  }
}
@keyframes spark {
  from {
    object-position: center bottom;
  }
  33.333% {
    object-position: center top;
  }
}
.battle-shell[data-motion='reduced'] .thunder-shout {
  animation: none;
  visibility: visible;
}
</style>

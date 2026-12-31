<template>
  <div class="light" aria-hidden="true">
    <div class="aura" />
    <div class="orbit" v-for="i in 3" :key="i" />
    <div class="ray" v-for="i in 12" :key="'ray' + i" />
    <div class="star" v-for="i in 14" :key="'star' + i" />
  </div>
</template>
<style scoped>
.light,
.light > * {
  position: absolute;
  pointer-events: none;
}
.light > * {
  opacity: 0;
}
.aura {
  inset: -240px;
  background: radial-gradient(closest-side, white 12%, #fff8c3ec 26%, #6ffaff99 47%, transparent 88%);
}
.orbit {
  inset: -36px -155px;
  border: 5px solid white;
  border-top-color: #a7ffff40;
  border-bottom-width: 9px;
  border-radius: 50%;
  box-shadow:
    0 3px 10px #48deff,
    inset 0 -6px 14px #48deff;
}
.orbit:nth-child(odd) {
  box-shadow:
    0 3px 10px #ffb01e,
    inset 0 -6px 14px #ffe876;
}
.ray {
  inset: -10px auto auto 0;
  width: 225px;
  height: 20px;
  transform-origin: left;
  clip-path: polygon(0 45%, 85% 0, 100% 50%, 85% 100%, 0 55%);
  background: linear-gradient(to right, #fff, #ffeda2, #ffffff00);
}
.star {
  inset: -23px -15px;
  background: #fff;
  clip-path: polygon(50% 0, 63% 37%, 100% 50%, 63% 63%, 50% 100%, 37% 63%, 0 50%, 37% 37%);
}
.star:nth-child(3n) {
  background: #ffeb83;
}
.star:nth-child(3n + 1) {
  background: #8affff;
}
</style>

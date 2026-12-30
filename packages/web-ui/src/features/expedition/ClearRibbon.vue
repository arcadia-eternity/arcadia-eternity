<template>
  <img class="clear-ribbon" src="./icons/clear-ribbon.svg" alt="" />
</template>

<style scoped>
.clear-ribbon {
  width: 1.55em;
  height: auto;
  flex: none;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px #051327);
}
.corner {
  position: absolute;
  right: 2px;
  bottom: 1.55em;
  width: clamp(21px, 1.65em, 34px);
}
@container (width < 740px) {
  .corner {
    width: 19px;
  }
}
</style>

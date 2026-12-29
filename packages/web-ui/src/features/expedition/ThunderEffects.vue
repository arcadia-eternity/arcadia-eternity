<script setup lang="ts">
defineProps<{
  blue: boolean
  foot: number
  floor: number
  height: number
  halfWidth: number
  strike: number
  landing: number
  jump: number
}>()
</script>

<template>
  <div class="thunder-act">
    <div class="sky"></div>
    <!-- 1042.swf stores the lettering backwards, separately from the two bursts.
         Pivot the point at the beak and keep the lettering readable on both sides. -->
    <div
      class="cry"
      :class="{ blue }"
      :style="{
        left: foot + (blue ? -1 : 1) * (halfWidth + 10) + 'px',
        top: floor - height * 0.45 + 'px',
      }"
    >
      <div class="point">
        <img class="burst" src="./thunder/319.svg" alt="" />
        <img class="flare" src="./thunder/321.svg" alt="" />
        <img class="letters" src="./thunder/320.svg" alt="我要秒杀你！" />
      </div>
    </div>
    <div
      class="field"
      :style="{ left: foot + 'px', top: floor + 'px', transform: blue ? 'scaleX(-1)' : undefined }"
      aria-hidden="true"
    >
      <svg class="spark" :style="{ bottom: height + 'px' }" viewBox="0 0 50 64">
        <path d="M20 4 5 39 22 34 16 60 45 19 29 23 40 4Z" fill="#ffed49" stroke="#784316" stroke-width="4" />
      </svg>
      <div
        class="corona"
        :style="{ width: height + 106 + 'px', left: -height / 2 - 53 + 'px', top: -height - 53 + 'px' }"
      >
        <svg viewBox="-150 -150 300 300">
          <circle r="89" stroke="#fffddc" stroke-width="3" stroke-dasharray="108 35" fill="none" />
          <g v-for="angle in [0, 120, 240]" :key="angle" :transform="'rotate(' + angle + ')'">
            <path
              d="M-91 -57 -47 -107 -59 -130 12 -100 56 -113 53 -94 96 -52 38 -84 42 -99 3 -87 -38 -104 -28 -93Z"
              fill="#ffdc3e"
              stroke="#fffce3"
              stroke-width="3"
            />
            <path d="M-73 -56 -54 -68 -47 -59 8 -81 -52 -71Z" fill="white" />
          </g>
        </svg>
      </div>
      <svg
        class="trail"
        :style="{ width: landing + 'px', height: jump + 86 + 'px', top: -jump - height / 2 - 43 + 'px' }"
        viewBox="0 0 500 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 13 220 51 170 18 396 105 372 68 496 166 277 108 285 129Z"
          fill="#ffbb12"
          stroke="#fff99c"
          stroke-width="8"
        />
        <path d="M0 24 252 80 225 55 488 160 263 96 270 108Z" fill="#fff" />
      </svg>
      <svg
        class="bolt"
        :style="{ left: strike + 'px', height: floor + 'px' }"
        viewBox="0 0 400 560"
        preserveAspectRatio="none"
      >
        <path
          d="M212 -8 105 174 189 156 98 384 194 354 200 560 301 282 193 321 290 96 208 120 300 -8Z"
          fill="#ffc026"
          stroke="#a86012"
          stroke-width="5"
          stroke-linejoin="round"
        />
        <path
          d="M243 -6 148 150 211 130 134 354 233 320 200 556 276 302 170 341 266 111 175 137 277 -6Z"
          fill="#fffdeb"
        />
        <path
          d="M131 88 59 205 115 189 43 353 71 342 12 432 91 327 69 332 146 158 83 180Z M254 262 338 170 303 257 364 240 300 418 344 261 282 279 316 205Z"
          fill="#fffdd8"
        />
      </svg>
      <svg class="shock" :style="{ left: strike + 'px' }" viewBox="-172 -130 344 180">
        <ellipse rx="124" ry="24" fill="none" stroke="#fffcd3" stroke-width="8" />
        <path
          d="M-51 -13 -156 -91 -139 -46 -170 -48 -89 -6 -120 -34 -109 -32 -121 -56Z M52 -17 126 -124 111 -70 166 -91 71 -9 123 -63 93 -50 106 -81Z"
          fill="#ffd324"
          stroke="#fffadc"
          stroke-width="4"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.thunder-act {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.sky,
.cry,
.field,
.field > * {
  position: absolute;
}
.sky,
.cry,
.field > * {
  opacity: 0;
}
.sky {
  inset: 0;
  z-index: 3;
  background: linear-gradient(#181544c9, #24205b88 50%, #15113100 78%);
}
.cry {
  z-index: 12;
}
.point {
  /* Shape 319's tip is at (-101.8, 14.95) from its registration point. */
  transform: scale(2) rotate(-14deg) translate(101.8px, -14.95px);
}
.blue .point {
  transform: scale(-2, 2) rotate(-14deg) translate(101.8px, -14.95px);
}
.cry img {
  position: absolute;
  max-width: none;
}
.burst {
  left: -102.8px;
  top: -48.15px;
}
.flare {
  left: -102.2px;
  top: -46.9px;
  opacity: 0;
}
.letters {
  left: -72.4px;
  top: 0.35px;
  transform: scaleX(-1);
}
.blue .letters {
  transform: none;
}
.field {
  z-index: 8;
}
.field > * {
  filter: drop-shadow(0 0 8px #ffe45b);
}
.spark {
  width: 50px;
  left: -25px;
}
.corona svg {
  width: 100%;
}
.trail {
  transform-origin: left top;
}
.bolt {
  width: 400px;
  margin-left: -200px;
  bottom: 0;
  transform-origin: center top;
}
.shock {
  width: 344px;
  margin-left: -172px;
  top: -130px;
}
</style>

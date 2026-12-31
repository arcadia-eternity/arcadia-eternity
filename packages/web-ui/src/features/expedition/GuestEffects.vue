<script setup lang="ts">
defineProps<{ kind: 'song' | 'hiss' | 'slap' | 'call'; line?: string; reverse?: boolean }>()
</script>

<template>
  <div class="guest-fx" aria-hidden="true">
    <template v-if="kind === 'song'">
      <svg v-for="i in 3" :key="i" class="note" viewBox="0 0 68 80">
        <path
          d="M32 52V6Q59 8 61 33Q54 24 43 24V60C43 78 7 83 7 65Q7 48 32 52Z"
          fill="currentColor"
          stroke="#532344"
          stroke-width="6"
          stroke-linejoin="round"
        />
        <ellipse cx="20" cy="60" rx="6" ry="3" fill="white" transform="rotate(-23 20 60)" />
      </svg>
    </template>
    <svg
      v-else-if="kind === 'hiss'"
      class="snarl"
      viewBox="-145 -85 290 170"
      stroke="#57291b"
      stroke-width="6"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <g v-for="i in [-1, 1]" :key="i" :transform="'scale(' + i + ' 1)'">
        <g class="ear">
          <path d="M36 -42L119 -32Q128 -29 118 -21L65 19Z" fill="#ed973c" />
          <path d="M66 -31L102 -26L73 -6" fill="#ff9383" stroke="none" />
        </g>
      </g>
      <path d="M-87 6C-87 -81 87 -81 87 6C87 83 -87 83 -87 6Z" fill="#ffbf63" />
      <path d="M-69 24Q-35 -19 0 3Q35 -19 69 24C52 68 -52 68 -69 24" stroke="none" fill="#fff1cc" />
      <path d="M-21 -51L-18 -39M0 -55V-39M21 -51L18 -39M-57 -17L-21 -5M57 -17L21 -5" />
      <path d="M-18 13Q0 60 18 13" fill="#ee5961" />
      <path d="M-29 7Q-17 28 0 7Q17 28 29 7" fill="#fff1cc" />
      <path d="M-7 1H7L0 7Z" fill="#57291b" />
      <path d="M-58 9L-97 5M58 9L97 5M-58 18L-95 26M58 18L95 26" />
      <path d="M84 -52L108 -72M96 -43L131 -52" stroke="#fff6ab" stroke-width="9" />
      <text
        v-if="line"
        :transform="reverse ? 'scale(-1 1)' : undefined"
        y="-85"
        fill="#fff3b7"
        paint-order="stroke"
        font-size="51"
        font-weight="900"
        text-anchor="middle"
      >
        {{ line }}
      </text>
    </svg>
    <svg v-else-if="kind === 'slap'" class="paw" viewBox="-100 -105 200 210" stroke="#552318" stroke-width="7">
      <path
        d="M-46 99L-56 44C-113 -2 -78 -61 -51 -49C-46 -106 -5 -98 0 -77C22 -112 59 -87 54 -51C98 -54 101 14 57 44L42 99"
        fill="#ffba51"
      />
      <g fill="#ff9175" stroke="none">
        <ellipse v-for="x in [-60, -22, 22, 60]" :key="x" :cx="x" :cy="Math.abs(x) > 40 ? -18 : -50" rx="13" ry="20" />
        <path d="M-39 22Q0 -37 39 22Q51 55 0 43Q-51 55 -39 22" />
      </g>
    </svg>
    <svg
      v-else
      class="call"
      viewBox="0 0 130 180"
      fill="none"
      stroke="#fff9bf"
      stroke-linecap="round"
      stroke-width="12"
    >
      <path d="M14 64Q35 90 14 116M42 40Q86 90 42 140M72 15Q142 90 72 165" />
    </svg>
    <svg v-if="kind === 'slap'" class="slashes" viewBox="0 0 240 200" fill="#fff3ae" stroke="#ec5722" stroke-width="4">
      <path
        v-for="x in [0, 34, 68]"
        :key="x"
        :transform="'translate(' + x + ' 0)'"
        d="M5 5Q81 110 170 166Q71 145 5 5Z"
      />
    </svg>
  </div>
</template>

<style scoped>
.guest-fx {
  position: absolute;
  pointer-events: none;
}
svg {
  position: absolute;
  overflow: visible;
  filter: drop-shadow(0 4px 1px #54240866);
}
.note {
  width: 68px;
  left: -34px;
  top: -40px;
  color: #ff8289;
}
.note:nth-child(2) {
  color: #68fff6;
}
.note:nth-child(3) {
  color: #ffe961;
}
.snarl {
  width: 260px;
  left: -130px;
  top: -76px;
}
.paw {
  width: 166px;
  left: -83px;
  top: -87px;
}
.slashes {
  width: 250px;
  left: -125px;
  top: -104px;
}
.call {
  width: 114px;
  top: -79px;
}
</style>

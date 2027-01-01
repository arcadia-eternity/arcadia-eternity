<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import i18next from 'i18next'
import { Z_INDEX } from '@/constants/zIndex'
import BattleGlyph from './BattleGlyph.vue'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ resolve: [confirmed: boolean] }>()
</script>

<template>
  <Transition name="surrender" @enter="el => el.querySelector('button')!.focus()">
    <div
      v-if="open"
      class="surrender-shade"
      :style="{ zIndex: Z_INDEX.CUSTOM_CONFIRM_DIALOG }"
      @keydown.esc.stop.prevent="emit('resolve', false)"
    >
      <section
        class="battle-surrender seer-window seer-window--metal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="surrender-title"
        aria-describedby="surrender-message"
      >
        <span class="seer-hex seer-hex--frame" aria-hidden="true"></span>
        <h2 id="surrender-title" class="seer-title">
          {{ i18next.t('surrender-confirm-title', { ns: 'battle', defaultValue: '确认投降' }) }}
        </h2>
        <p id="surrender-message" class="seer-inset seer-scan">
          <BattleGlyph name="flag" aria-hidden="true" />
          {{
            i18next.t('surrender-confirm-message', {
              ns: 'battle',
              defaultValue: '确定要投降吗？投降后将直接结束战斗。',
            })
          }}
        </p>
        <SeerButton variant="reflect" @click="emit('resolve', false)">
          {{ i18next.t('cancel', { ns: 'battle', defaultValue: '取消' }) }}
        </SeerButton>
        <SeerButton variant="reflect" tone="gold" @click="emit('resolve', true)">
          {{ i18next.t('surrender-confirm-button', { ns: 'battle', defaultValue: '投降' }) }}
        </SeerButton>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
.surrender-shade {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #010815b8;
}
.surrender-enter-active,
.surrender-leave-active {
  transition: opacity 150ms ease;
}
.surrender-enter-from,
.surrender-leave-to {
  opacity: 0;
}
.battle-surrender {
  position: relative;
  width: min(430px, 92%);
  padding: 22px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.battle-surrender :is(h2, p) {
  grid-column: 1/-1;
}
.battle-surrender p {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 15px 12px;
  font: 16px/1.6 var(--seer-body);
}
.battle-surrender svg {
  width: 26px;
  height: 26px;
  flex: none;
  color: #ffad76;
}
.battle-surrender button {
  min-height: 42px;
  font-size: 17px;
  border-radius: 8px;
}
.battle-portrait .battle-surrender {
  padding: 18px;
  gap: 14px;
}
.battle-portrait .battle-surrender p {
  font-size: 14px;
}
</style>

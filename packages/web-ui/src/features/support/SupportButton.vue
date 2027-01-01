<script setup lang="ts">
import { ref } from 'vue'
import { HeartIcon } from '@heroicons/vue/24/solid'
import { Close } from '@element-plus/icons-vue'
import { isDesktop } from '@/utils/env'
import { sponsors, thanks, toyChargeMinPrice, webPaymentCodes } from './support'
import ToyCharge from './ToyCharge.vue'

defineProps<{ expedition?: boolean }>()
const toy = import.meta.env.MODE === 'expedition-toy'
const dialog = ref<HTMLDialogElement>()
const visible = ref(false)
const selected = ref(toy ? undefined : webPaymentCodes[0])
const base = import.meta.env.BASE_URL
function open() {
  visible.value = true
  dialog.value?.showModal()
}
</script>

<template>
  <button type="button" class="support-open" :class="{ expedition, 'seer-glass exp-action': expedition }" aria-haspopup="dialog" @click="open">
    <HeartIcon aria-hidden="true" />赞助与感谢
  </button>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="support-dialog"
      :class="{ expedition }"
      aria-label="赞助与感谢"
      @close="visible = false"
    >
      <header>
        <HeartIcon aria-hidden="true" />
        <h2>赞助与感谢</h2>
        <button type="button" aria-label="关闭赞助与感谢" @click="dialog?.close()"><Close /></button>
      </header>
      <div v-if="visible" class="content seer-scroll">
        <p v-if="!toy && !isDesktop && selected" class="payment-note">付款时请备注可公开的昵称或「匿名」。</p>
        <p v-else>谢谢你支持灯泡和阿卡迪亚远征！</p>
        <div v-if="toy || !isDesktop" class="channels">
          <ToyCharge v-if="toy" :min-price="toyChargeMinPrice" />
          <template v-else-if="selected">
            <div v-if="webPaymentCodes.length > 1" class="methods" role="group" aria-label="赞助方式">
              <button
                v-for="code in webPaymentCodes"
                :key="code.file"
                type="button"
                :aria-pressed="selected.file === code.file"
                @click="selected = code"
              >
                {{ code.label }}
              </button>
            </div>
            <a
              class="payment-card"
              :href="base + 'support/' + selected.file"
              :download="selected.file"
              :aria-label="'保存' + selected.label + '收款码'"
            >
              <img
                :key="selected.file"
                :src="base + 'support/' + selected.file"
                :alt="selected.label + '收款码'"
                :style="selected.frame"
              />
            </a>
          </template>
        </div>
        <a
          v-if="!toy && !isDesktop"
          class="ledger"
          href="https://docs.qq.com/sheet/DSWxwTkFkbVZidEFL?tab=000001"
          target="_blank"
          rel="noopener noreferrer"
        >
          财务公示账本
        </a>
        <section v-if="sponsors.length">
          <h3>赞助名单</h3>
          <ul>
            <li v-for="name in sponsors" :key="name">{{ name }}</li>
          </ul>
        </section>
        <section>
          <h3>特别感谢</h3>
          <ul v-if="thanks.length">
            <li v-for="name in thanks" :key="name">{{ name }}</li>
          </ul>
          <p>感谢大家帮忙测试、反馈问题、分享配队。</p>
        </section>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.support-open,
.support-dialog header,
.methods {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}
button.support-open {
  place-self: center;
  cursor: pointer;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 22px;
  font-size: 15px;
  font-weight: 600;
  color: #9f2854;
}
.support-open:hover {
  background: #fff1f4;
}
button.support-open.expedition {
  color: #fff2db;
  border: 1px solid #ffffff42;
  background: #071b30d9;
}
.support-open svg,
.support-dialog svg {
  width: 20px;
  height: 20px;
}
.support-open svg,
.support-dialog header > svg {
  color: #e34273;
}
.expedition svg {
  color: #ff9bad;
}
.support-dialog {
  --rule: #dce5ef;
  --muted: #53637b;
  --tint: #f1f5fa;
  box-sizing: border-box;
  margin: auto;
  width: min(92vw, 480px);
  max-height: 88dvh;
  padding: 0;
  border-radius: 18px;
  border: 1px solid var(--rule);
  background: white;
  color: #1d3049;
  text-align: center;
  box-shadow: 0 16px 64px #020b2440;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
.support-dialog.expedition {
  --rule: #80cfe454;
  --muted: #bad4e6;
  --tint: #ffffff12;
  background: linear-gradient(#173d59, #091d33);
  color: #f6fbff;
}
.support-dialog::backdrop {
  background: #041022b8;
}
header {
  padding: 8px 12px 8px 22px;
  border-bottom: 1px solid var(--rule);
}
h2 {
  flex: 1;
  font-size: 19px;
  font-weight: 800;
  text-align: left;
}
header button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  cursor: pointer;
  border-radius: 50%;
}
header button:hover,
.methods,
li {
  background: var(--tint);
}
.content {
  padding: 20px;
  overflow-y: auto;
}
.payment-note {
  font-size: 14px;
  font-weight: 600;
  text-wrap: balance;
}
.support-dialog[open] {
  display: flex;
  flex-direction: column;
}
.channels,
ul {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.channels {
  margin-top: 16px;
  flex-direction: column;
}
.methods {
  padding: 4px;
  border-radius: 26px;
  font-size: 15px;
}
.methods button {
  min-height: 44px;
  min-width: 94px;
  cursor: pointer;
  border-radius: 24px;
}
.methods [aria-pressed='true'] {
  background: #1266c4;
  color: white;
  font-weight: 700;
}
.payment-card {
  display: block;
  width: min(100%, 244px);
  border-radius: 14px;
  overflow: hidden;
}
.payment-card img {
  display: block;
  width: 100%;
  max-width: none;
}
.ledger {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: #1266c4;
  font-size: 14px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.expedition .ledger {
  color: #90e5ff;
}
.ledger + section {
  margin-top: 0;
}
@media (min-width: 480px) and (max-height: 510px) {
  .support-dialog {
    max-height: 96dvh;
  }
  .content {
    padding-top: 8px;
  }
  .channels {
    flex-direction: row;
    gap: 20px;
    margin-top: 8px;
  }
  .methods {
    flex-direction: column;
  }
  .payment-card {
    width: clamp(170px, 84dvh - 96px, 244px);
  }
}
section {
  border-top: 1px solid var(--rule);
  margin-top: 20px;
  padding-top: 16px;
}
h3 {
  font-weight: 700;
  margin-bottom: 10px;
}
section p {
  color: var(--muted);
  font-size: 14px;
}
ul + p {
  margin-top: 12px;
}
li {
  padding: 5px 12px;
  border-radius: 8px;
}
</style>

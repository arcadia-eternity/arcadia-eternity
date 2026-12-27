<script setup lang="ts">
import { onMounted, ref } from 'vue'

interface ChargeSDK {
  isSupport(ability: 'openChargePanel'): Promise<boolean>
  openChargePanel(options: { minPrice: number }): Promise<void>
}
const props = defineProps<{ minPrice: number | null }>()
const ready = ref(false)
const pending = ref(false)
const message = ref('')
let sdk: ChargeSDK | undefined

onMounted(async () => {
  if (!props.minPrice) return
  try {
    sdk = (window as Window & { toy?: ChargeSDK }).toy
    if (sdk?.openChargePanel && (await sdk.isSupport('openChargePanel'))) {
      ready.value = true
      return
    }
  } catch {
    // Older hosts may reject the capability check.
  }
  message.value = '充电暂不可用，请稍后在哔哩哔哩 App 内重试。'
})

async function charge() {
  if (!ready.value || pending.value || !sdk || !props.minPrice) return
  pending.value = true
  message.value = ''
  try {
    // Must run in the click gesture. Opening the panel does not confirm payment.
    await sdk.openChargePanel({ minPrice: props.minPrice })
  } catch {
    message.value = '未能打开充电面板，请稍后重试。'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <button type="button" :disabled="!ready || pending" @click="charge">
    {{ minPrice ? '去 B 站包月充电' : 'B 站充电暂未开放' }}
  </button>
  <p v-if="message" role="status">{{ message }}</p>
</template>

<style scoped>
button {
  min-height: 44px;
  padding: 8px 24px;
  border-radius: 24px;
  font-weight: 700;
  background: #be225d;
  color: white;
  cursor: pointer;
}
button:disabled {
  background: #ffffff12;
  color: #c4d9e9;
  cursor: default;
}
p {
  margin-top: 8px;
  font-size: 14px;
}
</style>

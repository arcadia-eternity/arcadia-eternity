<script setup lang="ts">
defineProps<{ url: string }>()
function selectAddress(event: Event) {
  if (event.target instanceof HTMLInputElement) event.target.select()
}
</script>

<template>
  <label class="block w-full text-sm">
    请在系统浏览器中打开此地址，重新登录管理后台后下载。
    <input
      class="block w-full rounded border border-solid border-slate-300 bg-transparent p-2"
      type="url"
      aria-label="管理页地址"
      readonly
      :value="url"
      @focus="selectAddress"
      @click="selectAddress"
    />
  </label>
</template>

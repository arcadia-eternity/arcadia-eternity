<script setup lang="ts">
defineProps<{ small?: boolean }>()
</script>
<template>
  <div class="seer-storage-empty" aria-label="空槽位">
    <svg :class="small ? 'size-4' : 'size-6'" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </div>
</template>

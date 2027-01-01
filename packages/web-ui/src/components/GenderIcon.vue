<script setup lang="ts">
import { Gender } from '@arcadia-eternity/const'
import { genderNames } from '@/utils/genderLabels'
import male from '@/assets/icons/seer-gender-male.svg'
import female from '@/assets/icons/seer-gender-female.svg'
import neutral from '@/assets/icons/seer-gender-neutral.svg'

defineProps<{ gender: Gender }>()

const icons = {
  [Gender.Male]: male,
  [Gender.Female]: female,
  [Gender.NoGender]: neutral,
}
</script>

<template>
  <img
    v-if="gender !== Gender.Fusion"
    class="seer-gender-icon"
    :src="icons[gender]"
    :alt="genderNames[gender]"
    :title="genderNames[gender]"
  />
  <span v-else>{{ genderNames[gender] }}</span>
</template>

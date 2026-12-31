<script setup lang="ts">
import { computed, inject, type Ref } from 'vue'
import type { ExpeditionContent, GemPreview, Member, Run } from '@arcadia-eternity/expedition'
import { bagRun, withRelicCost, skillUpgrades } from './labels'
import ExpeditionSkillView from './ExpeditionSkillView.vue'

const props = defineProps<{
  content: ExpeditionContent
  member?: Member
  move: string
  replacing?: string
  largeIcon?: boolean
  compact?: boolean
  level?: number
  preview?: GemPreview
}>()
const skill = computed(() => props.content.index.getSkill(props.move))
const owner = computed(() =>
  !props.member || props.replacing === undefined
    ? props.member
    : {
        ...props.member,
        skills: props.replacing
          ? props.member.skills.map(id => (id === props.replacing ? props.move : id))
          : [...props.member.skills, props.move],
      },
)
const run = inject<Ref<Run> | undefined>(bagRun, undefined)
const value = computed(() =>
  withRelicCost(
    props.preview ?? (owner.value && props.content.rewards.preview?.(owner.value, props.move)) ?? skill.value,
    run && props.content.rewards.benefits(run.value),
  ),
)
const upgrades = computed(
  () =>
    props.member &&
    skillUpgrades(props.member, props.move).map(id => {
      const item = props.content.rewards.item(id)
      return { id, family: item.gem?.family, title: item.title, detail: item.detail }
    }),
)
</script>

<template>
  <ExpeditionSkillView
    :skill="{ ...skill, ...value, id: move }"
    :upgrades="compact ? undefined : upgrades"
    :compact="compact"
    :level="level"
    :large-icon="largeIcon"
  />
</template>

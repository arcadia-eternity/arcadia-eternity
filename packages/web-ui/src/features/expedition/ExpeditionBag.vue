<script setup lang="ts">
import type { Member, Run } from '@arcadia-eternity/expedition'
import ContentDescription from '@/components/ContentDescription'
import { computed, provide, toRef } from 'vue'
import { bagRun, emblemName, emblemDescription } from './labels'
import PartnerArt from './PartnerArt.vue'
import ExpeditionParty from './ExpeditionParty.vue'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'
const data = useGameDataStore()
const props = defineProps<{
  run: Run
  member: Member
  doubles?: boolean
  selected?: string
  locked?: boolean
  status?: string
  eligible?: string[]
}>()
const traits = computed(() => [
  ...(props.member.ability ? [{ label: '特性', id: props.member.ability }] : []),
  { label: '纹章', id: props.member.emblem },
])
provide(bagRun, toRef(props, 'run'))
const emit = defineEmits<{ select: [id: string] }>()
</script>
<template>
  <div class="squad" :class="{ locked }">
    <aside class="profile">
      <div class="identity">
        <ExpeditionMemberHeader :member="member" :status="status" />
        <PartnerArt :key="member.id" :species="member.species" />
        <span>{{ gameplayName('nature', member.nature, data.getNature(member.nature)?.name) }}</span>
        <slot name="profile" />
      </div>
      <div class="traits">
        <div v-for="trait in traits" :key="trait.label">
          {{ trait.label }} <strong>{{ trait.id ? emblemName(trait.id) : '无' }}</strong>
          <ContentDescription
            v-if="trait.id"
            namespace="mark"
            :content-id="trait.id"
            :fallback="emblemDescription(trait.id)"
            :context="{ mark: data.getMark(trait.id) }"
          />
        </div>
      </div>
    </aside>
    <div class="sheet">
      <slot />
    </div>
    <ExpeditionParty
      :run="run"
      :doubles="doubles"
      :selected="selected ?? member.id"
      :disabled="locked"
      :eligible="eligible"
      @select="emit('select', $event)"
    />
  </div>
</template>
<style scoped>
.squad {
  display: grid;
  gap: 1rem;
  min-width: 0;
  max-width: 80rem;
  margin: auto;
  grid-template-columns: minmax(15rem, 31%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
}
.squad > .party-strip {
  grid-column: 1/-1;
  position: static;
  justify-content: safe center;
  padding: 0.65rem 0;
  border-top: 1px solid #34536e;
}
.squad > .party-strip :deep(button) {
  flex: 1 0 auto;
  max-width: 16rem;
  justify-content: center;
}
.squad > .party-strip :deep(button[aria-pressed='true']) {
  box-shadow: inset 0 -3px #54ebff;
}
.profile .identity {
  gap: 1rem;
}
.profile,
.sheet {
  overflow: auto;
  min-width: 0;
}
.profile {
  padding: 0.75rem;
  background: #132e48;
  border-radius: 1rem;
}
.profile .identity {
  flex-direction: column;
}
.profile .identity :slotted(button) {
  margin: 0;
  width: 100%;
}
.profile .partner-art {
  width: 100%;
  height: clamp(8rem, 36vh, 23rem);
  background: radial-gradient(ellipse, #34749b, transparent 70%);
}
.sheet {
  padding: 4px;
}
.identity {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.traits {
  margin: 8px 0;
  display: grid;
  gap: 0.75rem;
  overflow-wrap: anywhere;
}
.traits strong {
  color: #9eedff;
}
.traits .content-description {
  margin-top: 0.2rem;
  color: #d1e2ef;
  font-size: 0.92em;
  line-height: 1.5;
}
@media (width < 730px) {
  .squad {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    height: auto;
    min-height: 100%;
  }
  .squad > .party-strip {
    position: sticky;
    bottom: -1rem;
    top: auto;
  }
  .profile .identity {
    display: grid;
    grid-template-columns: minmax(0, 34%) 1fr;
    gap: 0.4rem 0.75rem;
  }
  .profile .partner-art {
    grid-column: 1;
    grid-row: 1/4;
    height: 8rem;
  }
  .profile :deep(.portrait) {
    display: none;
  }
  .profile :deep(.member-header) {
    padding: 0;
  }
  .profile .identity :slotted(button) {
    width: fit-content;
    padding: 0.35rem 0.7rem;
  }
  .profile .traits {
    margin: 0.65rem 0 0;
  }
  .squad {
    gap: 0.6rem;
  }
  .sheet,
  .profile {
    overflow: visible;
  }
  .sheet {
    padding: 0;
  }
  .squad > .party-strip :deep(button) {
    flex-direction: column;
    flex-basis: 6rem;
    padding: 0.25rem;
    font-size: 0.8rem;
    gap: 0.12rem;
  }
  .squad > .party-strip :deep(b),
  .squad > .party-strip :deep(small) {
    justify-content: center;
    white-space: nowrap;
  }
  .squad > .party-strip :deep(b svg) {
    display: none;
  }
}

@media (width >= 730px) {
  .squad > .party-strip :deep(.party-avatar) {
    width: 4rem;
    height: 4rem;
  }
  .squad > .party-strip :deep(button) {
    gap: 0.8rem;
    background: linear-gradient(#244d70, #112e49);
    border-radius: 0.85rem;
  }
  .squad > .party-strip :deep(button[aria-pressed='true']) {
    background: linear-gradient(#277794, #12435b);
    border-color: #84edff;
  }
}
.squad > .party-strip:has(button:nth-child(4)) :deep(button) {
  flex: 1 1 0;
  min-width: 0;
  padding-inline: 0.15rem;
}
@media (width < 1320px) {
  .squad > .party-strip:has(button:nth-child(4)) :deep(button) {
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b),
  .squad > .party-strip:has(button:nth-child(4)) :deep(small) {
    justify-content: center;
    flex-wrap: wrap;
  }
}
@media (width < 850px) {
  .squad > .party-strip:has(button:nth-child(4)) {
    gap: 0.2rem;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(button) {
    position: relative;
    padding: 0.35rem 0;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(button > span:last-child) {
    width: 90%;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b),
  .squad > .party-strip:has(button:nth-child(4)) :deep(small) {
    font-size: 0;
    gap: 0;
    height: 0;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(small > *) {
    display: none;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(b svg) {
    display: block;
    position: absolute;
    top: 0;
    right: 0;
    font-size: 1rem;
    color: #ffe371;
    background: #0b233e;
    border-radius: 3px;
  }
  .squad > .party-strip:has(button:nth-child(4)) :deep(.party-avatar) {
    width: 40px;
    height: 40px;
  }
}
@media (width<730px) {
  .squad.locked > .party-strip {
    position: static;
  }
}
</style>

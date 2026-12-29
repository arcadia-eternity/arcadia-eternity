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
    <aside class="profile seer-display">
      <div class="dossier seer-scroll">
        <div class="identity">
          <ExpeditionMemberHeader :member="member" :status="status" />
          <div class="habitat seer-pedestal">
            <div class="seer-radar" aria-hidden="true"></div>
            <PartnerArt :key="member.id" :species="member.species" />
          </div>
          <span class="nature"
            >性格　<b>{{ gameplayName('nature', member.nature, data.getNature(member.nature)?.name) }}</b></span
          >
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
      </div>
    </aside>
    <div class="sheet seer-scroll">
      <slot />
    </div>
    <ExpeditionParty
      compact
      :run="run"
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
  grid-template-columns: minmax(15rem, 30%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  gap: 10px clamp(12px, 2vw, 30px);
}
.profile {
  min-height: 0;
  padding: 7px 4px;
}
.dossier,
.sheet {
  min-width: 0;
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  padding-inline: clamp(8px, 1.1vw, 16px);
}
.identity {
  display: grid;
  justify-items: center;
  gap: 8px;
}
.identity :deep(.portrait) {
  display: none;
}
.identity :deep(.member-header) {
  padding: 4px 0;
}
.identity :deep(:is(.facts, .name, .exp)) {
  justify-content: center;
}
.habitat {
  position: relative;
  isolation: isolate;
  width: min(100%, 31vh);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  color: #27eaffaa;
}
.habitat .seer-radar {
  width: 94%;
  left: 3%;
  position: absolute;
  top: 0;
}
.partner-art {
  position: absolute;
  inset: 7% 9% 10%;
  z-index: 2;
}
.nature {
  color: var(--seer-light);
}
.nature b {
  color: #ffed8a;
  font-weight: normal;
}
.traits {
  overflow-wrap: anywhere;
  margin-top: 10px;
}
.traits > div {
  color: var(--seer-cyan);
  border-top: 1px solid var(--seer-rule);
  padding: 7px 0;
}
.traits strong {
  color: var(--seer-gold);
  margin-left: 0.45em;
}
.traits .content-description {
  color: var(--seer-text);
  font-size: 0.92em;
  margin-top: 3px;
}
.squad > .party-strip {
  grid-column: 1/-1;
  border-top: 1px solid #24788d;
  padding: 8px 3px 2px;
}
.squad .party-strip :deep(button) {
  max-width: 14rem;
}
.squad .party-strip :deep(button[aria-pressed='true']) {
  border-color: var(--seer-light);
  box-shadow:
    inset 0 0 15px #18edff6b,
    0 0 4px #20d9eb88;
}
@media (width < 730px) {
  .squad {
    display: flex;
    flex-direction: column;
    height: auto;
    min-height: 100%;
    gap: 9px;
  }
  .dossier,
  .sheet {
    height: auto;
    padding: 0 5px;
    overflow: visible;
  }
  .identity {
    grid-template-columns: 32% 1fr;
    gap: 3px 8px;
  }
  .habitat {
    grid-row: 1/4;
  }
  .identity :deep(.member-header) {
    font-size: 13px;
  }
  .traits {
    margin-top: 6px;
  }
  .traits > div {
    padding: 4px 0;
  }
  .sheet {
    flex: 1;
  }
  .squad:not(.locked) > .party-strip {
    position: sticky;
    bottom: -6px;
    z-index: 3;
    background: #041323;
    padding-bottom: 6px;
  }
}
@media (width >= 980px) and (height >= 620px) {
  .squad > .party-strip:not(:has(button:nth-child(5))) :deep(button) {
    flex-direction: row;
    gap: 12px;
    padding: 8px 12px;
  }
  .squad .party-strip :deep(.party-avatar) {
    width: 52px;
    height: 52px;
  }
}
@media (width < 980px), (height < 620px) {
  .squad > .party-strip {
    gap: 5px;
  }
  .squad .party-strip :deep(button) {
    flex: 1 1 0;
    padding-block: 3px;
    gap: 2px;
  }
  .squad .party-strip :deep(.party-avatar) {
    width: 35px;
    height: 35px;
  }
  .squad .party-strip :deep(small) {
    display: none;
  }
  .squad .party-strip:has(button:nth-child(4)) :deep(b) {
    font-size: 0;
  }
}
</style>

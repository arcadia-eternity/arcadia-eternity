<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CircleCheck, Lock, Switch } from '@element-plus/icons-vue'
import { selectableStories, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'

const props = defineProps<{ content: ExpeditionContent; profile: Profile }>()
const story = defineModel<string>({ required: true })
const emit = defineEmits<{ close: [] }>()
const data = useGameDataStore()
const world = props.content.world!
const dialog = ref<HTMLDialogElement>()
const draft = ref(story.value)
const available = computed(() => new Set(selectableStories(props.content, props.profile).map(s => s.id)))
const requirements: Record<string, string> = {
  joseph: '集齐北部七氏族的普通、稀有和地区首领精灵，以及七只试炼灵兽。',
  satan: '集齐七宗罪的 7 只精灵。',
  stargazer: '集齐全部 6 对星系精灵，共 12 只。',
}
onMounted(() => dialog.value?.showModal())
function confirm() {
  if (draft.value && !available.value.has(draft.value)) return
  story.value = draft.value
  dialog.value?.close()
}
</script>
<template>
  <dialog
    class="seer-window seer-window--metal seer-scan"
    ref="dialog"
    aria-label="选择终章首领"
    @close="emit('close')"
  >
    <header>
      <h2 class="seer-art">选择终章首领</h2>
      <button class="seer-btn seer-btn--close" aria-label="关闭" @click="dialog?.close()"></button>
    </header>
    <div class="choices seer-scroll">
      <button
        v-for="s in world.spec.stories"
        :key="s.id"
        class="boss seer-cut"
        :class="{ 'seer-cut--gold': draft === s.id }"
        :disabled="!available.has(s.id)"
        :aria-pressed="draft === s.id"
        @click="draft = s.id"
      >
        <PetIcon
          aria-hidden="true"
          :species="data.getSpecies(s.final.species)"
          :id="data.getSpecies(s.final.species)?.num"
        />
        <span
          ><b>{{ world.name(s.final.species) }}</b
          ><span class="title">{{ s.title }}</span>
          <span class="condition">{{ requirements[s.id] ?? '满足图鉴中的首领招募条件。' }}</span>
        </span>
        <small v-if="!available.has(s.id)"><Lock />未解锁</small>
        <small v-else-if="draft === s.id"><CircleCheck />已选择</small>
        <small v-else>已解锁</small>
      </button>
    </div>
    <p>已拥有对应首领时，该剧本也会自动解锁。</p>
    <footer>
      <button class="seer-btn seer-btn--reflect" :aria-pressed="!draft" @click="draft = ''"><Switch />随机剧本</button>
      <button
        class="confirm seer-btn seer-btn--reflect seer-btn--gold"
        :disabled="!!draft && !available.has(draft)"
        @click="confirm"
      >
        确认选择
      </button>
    </footer>
  </dialog>
</template>
<style scoped>
dialog {
  margin: auto;
  width: min(700px, 96vw);
  max-width: none;
  max-height: 94dvh;
  font: 16px/1.4 var(--seer-body);
}
dialog[open] {
  display: flex;
  flex-direction: column;
}
dialog::backdrop {
  background: #010916bb;
}
header,
footer,
small {
  display: flex;
  align-items: center;
  gap: 6px;
}
header {
  position: relative;
  justify-content: center;
  padding: 10px 36px;
  border-bottom: 1px solid var(--seer-rim);
}
h2 {
  margin: 0;
  font-size: clamp(20px, 4vw, 28px);
}
.seer-btn--close {
  position: absolute;
  right: 6px;
}
.choices {
  display: grid;
  grid-auto-rows: max-content;
  overflow-y: auto;
  gap: 10px;
  margin: 14px 8px 0 16px;
  padding-right: 14px;
}
.boss {
  display: grid;
  grid-template-columns: clamp(52px, 12vw, 84px) 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 12px 16px;
  text-align: left;
  background: #030e19;
  color: var(--seer-cyan);
  cursor: pointer;
}
.boss:disabled {
  --seer-edge: #387288;
  cursor: default;
}
.boss:enabled:hover {
  background: #092838;
}
.boss[aria-pressed='true'] b,
.title {
  color: var(--seer-gold);
}
.pet-icon {
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid var(--seer-edge);
  border-radius: 5px;
}
b {
  font: 21px var(--seer-title);
}
.title {
  display: inline-block;
  margin-left: 10px;
}
.condition {
  display: block;
  color: var(--seer-text);
  margin-top: 4px;
}
small {
  white-space: nowrap;
  color: #afff64;
}
.boss:disabled small,
p {
  color: #accbd9;
}
svg {
  width: 1em;
  height: 1em;
}
p {
  font-size: 14px;
  margin: 10px 18px;
}
footer {
  justify-content: space-between;
  border-top: 1px solid var(--seer-rim);
  padding: 10px 16px;
}
@media (max-width: 500px) {
  .boss {
    grid-template-columns: 56px 1fr;
    gap: 4px 10px;
    font-size: 14px;
    padding: 10px;
  }
  small {
    grid-column: 2;
  }
  .title {
    display: block;
    margin: 0;
  }
}
</style>

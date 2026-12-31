<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CircleCheck, Close, Compass, Lock, Switch } from '@element-plus/icons-vue'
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
  <dialog ref="dialog" aria-label="选择终章首领" @close="emit('close')">
    <header>
      <Compass />
      <h2>选择终章首领</h2>
      <button aria-label="关闭" @click="dialog?.close()"><Close /></button>
    </header>
    <div class="choices">
      <button
        v-for="s in world.spec.stories"
        :key="s.id"
        class="boss"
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
      <button :aria-pressed="!draft" @click="draft = ''"><Switch />随机剧本</button>
      <button class="confirm" :disabled="!!draft && !available.has(draft)" @click="confirm">确认选择</button>
    </footer>
  </dialog>
</template>
<style scoped>
dialog {
  margin: auto;
  padding: 0;
  width: min(740px, 96vw);
  max-width: none;
  max-height: 95dvh;
  overflow: auto;
  background: linear-gradient(150deg, #163756, #091e34 55%);
  color: #ecf8ff;
  border: 1px solid #6699b8;
  border-radius: 20px;
  box-shadow:
    0 24px 70px #0009,
    inset 0 1px #bbf4ff55;
  font-size: 16px;
}
dialog::backdrop {
  background: #020b1ac9;
  backdrop-filter: blur(5px);
}
header,
footer,
button,
small {
  display: flex;
  align-items: center;
  gap: 12px;
}
button {
  cursor: pointer;
  color: inherit;
  background: linear-gradient(#244966, #112741);
  border: 1px solid #527393;
  border-radius: 10px;
  font: inherit;
  font-weight: 700;
  padding: 11px 19px;
  justify-content: center;
}
button:enabled:hover,
button[aria-pressed='true'] {
  border-color: #78f7ff;
  color: #78f7ff;
}
button:disabled {
  cursor: default;
}
svg {
  width: 1.2em;
  height: 1.2em;
}
header {
  padding: 18px 24px;
  border-bottom: 1px solid #42607e;
  background: linear-gradient(110deg, #205173, #122944);
}
h2 {
  font-size: 24px;
  letter-spacing: 2px;
  margin: 0;
}
header > svg {
  color: #7cf4ff;
  width: 32px;
  height: 32px;
}
header button {
  margin-left: auto;
  width: 36px;
  height: 36px;
  padding: 0;
}
.choices {
  padding: 20px 24px 0;
  display: grid;
  gap: 12px;
}
.boss {
  display: grid;
  grid-template-columns: 94px 1fr auto;
  gap: 18px;
  padding: 12px 18px 12px 12px;
  text-align: left;
  background: linear-gradient(110deg, #183a58, #102940);
  border-color: #395a76;
  border-radius: 14px;
}
.boss:disabled {
  background: #0c2036;
  border-color: #314b65;
}
.boss[aria-pressed='true'] {
  color: white;
  background: linear-gradient(105deg, #145269, #103047);
  box-shadow:
    inset 0 0 0 1px #69f5ff,
    0 0 16px #42e4fe18;
}
.pet-icon {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 12px;
  box-shadow: inset 0 0 0 2px #dfedff50;
  background-color: #071a2e;
}
b {
  font-size: 22px;
}
.title {
  font-size: 14px;
  font-weight: 500;
  color: #b8d9ee;
  display: inline-block;
  margin-left: 12px;
}
.condition {
  display: block;
  margin-top: 7px;
  font-size: 15px;
  font-weight: 400;
  line-height: 1.6;
  color: #bdd3e5;
}
small {
  color: #acbfd0;
  font-size: 14px;
  gap: 6px;
  white-space: nowrap;
}
.boss:enabled small {
  color: #7af7ff;
}
p {
  font-size: 14px;
  color: #9dbcd3;
  margin: 14px 24px 18px;
}
footer {
  border-top: 1px solid #375570;
  background: #06182d;
  padding: 16px 24px;
  position: sticky;
  bottom: 0;
}
button.confirm {
  margin-left: auto;
  color: #40280b;
  background: linear-gradient(#ffe995, #ffb43c);
  border-color: #fff1a7;
  padding-inline: 34px;
}
button.confirm:enabled:hover {
  color: #40280b;
  filter: brightness(1.1);
}
@media (max-width: 610px) {
  header,
  footer {
    padding: 12px;
  }
  .choices {
    padding: 12px 10px 0;
  }
  .boss {
    grid-template-columns: 64px 1fr;
    gap: 4px 10px;
    padding: 10px;
    position: relative;
  }
  .pet-icon {
    align-self: start;
  }
  .title {
    display: block;
    margin: 3px 0;
  }
  b {
    font-size: 18px;
    display: block;
    padding-right: 68px;
  }
  small {
    position: absolute;
    right: 9px;
    top: 13px;
    font-size: 12px;
  }
  .condition {
    font-size: 14px;
  }
  p {
    margin: 12px;
  }
  button.confirm {
    padding-inline: 16px;
  }
  h2 {
    font-size: 20px;
  }
}
</style>

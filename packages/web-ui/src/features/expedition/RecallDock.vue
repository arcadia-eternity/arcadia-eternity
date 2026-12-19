<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { recallWindow, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import { skillName } from './labels'
import ExpeditionMemberHeader from './ExpeditionMemberHeader.vue'
import ExpeditionParty from './ExpeditionParty.vue'
import ExpeditionSkill from './ExpeditionSkill.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'

const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const panel = computed(() => recallWindow(props.content, props.current))
const selected = ref('')
const replacing = ref<string>()
const open = ref(true)
watch(panel, () => {
  selected.value = ''
  replacing.value = undefined
})
const choice = computed(() => panel.value.choices.find(x => x.move === selected.value))
function closeEditor() {
  open.value = false
  selected.value = ''
  replacing.value = undefined
}
function apply(action: Parameters<typeof panel.value.actions.execute>[0]) {
  const { actions } = panel.value
  if (!actions.canExecute(action)) return
  actions.execute(action)
  closeEditor()
  emit('change', actions.checkpoint.state)
}
function learn() {
  if (choice.value && replacing.value !== undefined) {
    apply(panel.value.learn(choice.value.move, replacing.value || null))
  }
}
</script>

<template>
  <section class="exp-dock recall-dock" aria-label="回忆招式">
    <button type="button" @click="open = true">{{ panel.member.name }} · 回忆招式（{{ panel.remaining }} 次）</button>
    <button type="button" @click="apply(panel.stop())">结束回忆</button>
    <ExpeditionSelection
      v-if="open"
      :title="panel.member.name + ' · 回忆 ' + panel.remaining + ' 次'"
      @close="closeEditor"
    >
      <ExpeditionParty :run="current.run" :selected="panel.member.id" disabled />
      <ExpeditionMemberHeader :member="panel.member" />
      <div class="selection-grid">
        <section class="selection-options">
          <h3>可回忆</h3>
          <button
            v-for="item in panel.choices"
            :key="item.move"
            :aria-pressed="selected === item.move"
            @click="
              () => {
                selected = item.move
                replacing = item.equip && !item.replace.length ? '' : undefined
              }
            "
          >
            <ExpeditionSkill
              :content="content"
              :member="panel.member"
              :move="item.move"
              :replacing="selected === item.move ? replacing : undefined"
            />
          </button>
        </section>
        <section v-if="choice" class="selection-options">
          <h3>替换招式</h3>
          <button v-if="choice.equip" :aria-pressed="replacing === ''" @click="replacing = ''">装入空槽</button>
          <button v-for="old in choice.replace" :key="old" :aria-pressed="old === replacing" @click="replacing = old">
            <ExpeditionSkill :content="content" :member="panel.member" :move="old" />
          </button>
        </section>
      </div>
      <p v-if="choice && replacing !== undefined">
        换招后 {{ [...panel.member.skills.filter(s => s !== replacing), choice.move].map(skillName).join('、') }}
      </p>
      <template #actions>
        <button :disabled="!choice || replacing === undefined" @click="learn">
          {{ replacing ? '用 ' + skillName(selected) + ' 替换 ' + skillName(replacing) : '确认回忆' }}
        </button>
      </template>
    </ExpeditionSelection>
  </section>
</template>

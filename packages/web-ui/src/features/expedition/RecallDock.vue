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
function decide(old?: string) {
  const { actions, learn, stop } = panel.value
  actions.execute(choice.value ? learn(choice.value.move, old ?? null) : stop())
  emit('change', actions.checkpoint.state)
}
</script>

<template>
  <section class="exp-dock recall-dock" aria-label="回忆招式">
    <button type="button" @click="open = true">{{ panel.member.name }} · 回忆招式（{{ panel.remaining }} 次）</button>
    <button
      type="button"
      @click="
        () => {
          selected = ''
          decide()
        }
      "
    >
      结束回忆
    </button>
    <ExpeditionSelection
      v-if="open"
      :title="panel.member.name + ' · 回忆 ' + panel.remaining + ' 次'"
      @close="
        () => {
          open = false
          selected = ''
          replacing = undefined
        }
      "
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
        <button :disabled="!choice || replacing === undefined" @click="decide(replacing || undefined)">
          {{ replacing ? '用 ' + skillName(selected) + ' 替换 ' + skillName(replacing) : '确认回忆' }}
        </button>
      </template>
    </ExpeditionSelection>
  </section>
</template>

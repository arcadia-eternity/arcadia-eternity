<template>
  <aside class="training seer-window seer-window--metal" aria-label="训练面板" :style="{ zIndex: Z_INDEX.TRAINING_PANEL }">
    <header class="seer-console">
      <h3 class="seer-title">训练面板</h3>
      <button class="seer-btn seer-btn--close" aria-label="关闭训练面板" @click="$emit('close')"></button>
    </header>
    <div class="training-body seer-dialog-body seer-scroll seer-scan">
      <p v-if="error" role="alert">{{ error }}</p>
      <fieldset :disabled="!training?.editable">
        <h4 class="seer-section-title">快速操作</h4>
        <div class="training-actions">
          <SeerButton
            variant="reflect"
            @click="currentPet && run({ type: 'set-hp', pet: currentPet.id, value: currentPet.maxHp })"
          >
            满血当前宠物
          </SeerButton>
          <SeerButton
            variant="reflect" tone="gold"
            @click="currentPlayer && run({ type: 'set-rage', player: currentPlayer.id, value: currentPlayer.maxRage })"
          >
            满怒气
          </SeerButton>
          <button
            class="seer-btn seer-btn--clear"
            title="刷新当前玩家的可用操作"
            @click="battleStore.refreshCurrentPlayerActions()"
          >
            刷新己方可选项
          </button>
          <button class="seer-btn seer-btn--clear" :disabled="!training?.choices.length" @click="run({ type: 'choose-ai' })">
            强制刷新AI选择
          </button>
        </div>

        <h4 class="seer-section-title">血量调节</h4>
        <div
          v-for="{ id, label, pet } in [
            { id: 'current-pet-hp', label: '当前宠物血量', pet: currentPet },
            { id: 'opponent-pet-hp', label: '对手宠物血量', pet: opponentPet },
          ]"
          :key="id"
          class="training-stat"
        >
          <label :for="id">{{ label }}</label>
          <output :for="id">{{ pet?.currentHp }} / {{ pet?.maxHp }}</output>
          <SeerRange
            :id="id"
            :max="pet?.maxHp ?? 0"
            :model-value="pet?.currentHp ?? 0"
            @change="pet && run({ type: 'set-hp', pet: pet.id, value: $event })"
          />
        </div>

        <h4 class="seer-section-title">怒气调节</h4>
        <div
          v-for="{ id, label, player } in [
            { id: 'current-rage', label: '当前玩家怒气', player: currentPlayer },
            { id: 'opponent-rage', label: '对手怒气', player: opponentPlayer },
          ]"
          :key="id"
          class="training-stat rage"
        >
          <label :for="id">{{ label }}</label>
          <output :for="id">{{ player?.rage }} / {{ player?.maxRage }}</output>
          <SeerRange
            :id="id"
            :max="player?.maxRage ?? 0"
            :model-value="player?.rage ?? 0"
            @change="player && run({ type: 'set-rage', player: player.id, value: $event })"
          />
        </div>

        <h4 class="seer-section-title">AI控制</h4>
        <div class="seer-field">
          强制AI选择
          <button
            class="seer-btn seer-btn--clear"
            title="刷新AI可用操作"
            aria-label="🔄 刷新"
            @click="run({ type: 'inspect' })"
          >刷新</button>
        </div>
        <div class="training-choices">
          <button
            v-for="choice in training?.choices"
            :key="choice.key"
            class="seer-tab seer-tab--gold"
            :aria-pressed="choice.selected"
            @click="run({ type: 'choose-ai', key: choice.key })"
          >
            {{ getActionDisplayName(choice) }}
          </button>
          <span v-if="!training?.choices.length">当前无可用操作</span>
        </div>
      </fieldset>

      <h4 class="seer-section-title">战斗状态信息</h4>
      <dl class="seer-fields">
        <div><dt>当前回合:</dt> <dd>{{ battleStore.battleState?.currentTurn }}</dd></div>
        <div><dt>战斗阶段:</dt> <dd>{{ battleStore.battleState?.currentPhase }}</dd></div>
        <div><dt>随机种子:</dt> <dd>{{ training?.seed ?? '未设置' }}</dd></div>
        <div><dt>消息数量:</dt> <dd>{{ battleStore.log.length }}</dd></div>
      </dl>
    </div>
  </aside>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import SeerRange from '@/components/SeerRange.vue'
import { Z_INDEX } from '@/constants/zIndex'
import { computed, shallowRef, ref, watch } from 'vue'
import type { TrainingCommand, TrainingState } from '@arcadia-eternity/battle/host'
import { useBattleStore } from '@/stores/battle'
import i18next from 'i18next'

defineEmits<{ close: [] }>()
const battleStore = useBattleStore()
const currentPlayer = computed(() => battleStore.currentPlayer)
const opponentPlayer = computed(() => battleStore.opponent)
const currentPet = computed(() => currentPlayer.value && battleStore.getPetById(currentPlayer.value.activePet))
const opponentPet = computed(() => opponentPlayer.value && battleStore.getPetById(opponentPlayer.value.activePet))
const training = shallowRef<TrainingState>()
const error = ref('')
let request = 0

async function run(command: TrainingCommand) {
  const system = battleStore.trainingSystem
  if (!system) return
  const id = ++request
  try {
    const state = await system.runTrainingCommand(command)
    if (battleStore.trainingSystem !== system) return
    if (id === request) {
      training.value = state
      error.value = ''
    }
    if (command.type === 'set-rage' || command.type === 'set-hp') await battleStore.refreshCurrentPlayerActions()
  } catch (cause) {
    if (id === request) error.value = cause instanceof Error ? cause.message : String(cause)
  }
}

watch(
  [
    () => battleStore.trainingSystem,
    () => battleStore.battleState?.currentTurn,
    () => battleStore.battleState?.currentPhase,
    () => battleStore.battleState?.status,
    () => opponentPlayer.value?.activePet,
    () => opponentPlayer.value?.rage,
  ],
  () => void run({ type: 'inspect' }),
  { immediate: true },
)

function getActionDisplayName(choice: TrainingState['choices'][number]) {
  switch (choice.type) {
    case 'use-skill':
      return `使用技能: ${i18next.t(`${choice.skillId}.name`, { ns: 'skill', defaultValue: choice.skillId })}`
    case 'switch-skill':
      return `${choice.petName} · ${choice.skillId ? i18next.t(`${choice.skillId}.name`, { ns: 'skill', defaultValue: choice.skillId }) : '待机'}`
    case 'switch-pet':
      return `切换宠物: ${choice.petName}`
    case 'surrender':
      return '投降'
    case 'do-nothing':
      return '什么都不做'
  }
}
</script>

<style scoped>
.training {
  position: absolute;
  top: 12px;
  right: 12px;
  width: min(384px, 100% - 24px);
  max-height: 80%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  font: 15px/1.4 var(--seer-body);
}
.training-body {
  padding-top: 0;
}
.training-body [role='alert'] {
  color: var(--seer-red);
  overflow-wrap: anywhere;
}
.training-body fieldset {
  border: 0;
  min-width: 0;
  padding: 0;
  margin: 0;
}
.training-body h4 {
  margin: 12px 0 8px;
}
.training-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.training-actions .seer-btn {
  padding-inline: 4px;
  min-height: 38px;
}
.training-stat {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
}
.training-stat .seer-range {
  grid-column: 1 / -1;
}
.training-stat output {
  font: 16px var(--seer-number);
  color: var(--seer-green);
}
.rage output {
  color: var(--seer-gold);
}
.training-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  overflow-wrap: anywhere;
}
</style>

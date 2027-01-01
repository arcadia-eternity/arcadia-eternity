<template>
  <div class="local-stage seer-sky">
    <div class="local-setup seer-ui seer-controls seer-window seer-window--metal">
      <h1 class="seer-title">本地对战</h1>

      <div class="setup-grid" :class="{ paired: !environmentTimer && !environmentSelection }">
        <div class="seer-inset seer-scan p-4 flex flex-col gap-3">
          <div v-if="showEnvironmentPicker" class="flex flex-wrap items-center gap-3">
            <label class="grid gap-1 flex-1 min-w-48">
              对战环境
              <el-select
                v-bind="seerSelect"
                v-model="selectedEnvironmentId"
                aria-label="对战环境"
                placeholder="选择对战环境"
                :clearable="!desktop && !bundledWeb"
                :disabled="discovering || loadingPhase === 'battle'"
                @change="changeEnvironment"
              >
                <el-option
                  v-for="choice in environmentChoices"
                  :key="choice.id"
                  :label="choice.name"
                  :value="choice.id"
                  :disabled="!choice.available"
                />
              </el-select>
            </label>
            <router-link to="/environments" class="text-(--seer-light) self-end py-1">查看环境</router-link>
          </div>
          <label v-if="selectedEnvironmentId" class="grid gap-1">
            临时附加包
            <el-select
              v-bind="seerSelect"
              v-model="attachedPackages"
              multiple
              clearable
              filterable
              aria-label="临时附加包"
              placeholder="选择内容包"
              :disabled="discovering || launching"
              @change="prepareConfiguration()"
            >
              <el-option
                :value="trainingKitId"
                label="训练工具包"
                :disabled="
                  (!environment && !attachedPackages.includes(trainingKitId)) || randomTeams || format === 'doubles'
                "
              />
              <el-option v-for="pkg in packageChoices" :key="pkg.id" :value="pkg.id" :label="pkg.label" />
            </el-select>
          </label>
          <p v-if="packageError" role="alert" class="text-red-600">{{ packageError }}</p>
          <p
            v-if="environment?.gameplayRevision"
            class="text-sm text-(--seer-sub)"
            :title="environment.gameplayRevision"
          >
            {{ usingPreviousVersion ? '上次应用版本' : '环境版本' }} {{ environment.gameplayRevision.slice(0, 8) }}
          </p>
          <div v-if="configurationError" class="flex flex-wrap items-center gap-2">
            <p role="alert" class="text-(--seer-red)">{{ configurationError }}</p>
            <SeerButton link type="primary" @click="prepareConfiguration({ discover: true })">重试</SeerButton>
          </div>
          <p v-if="poolIssue" role="status">{{ poolIssue }}</p>
          <template v-if="!randomTeams">
            <TeamLibrarySelect
              :delegate="teamSelectors[0]!"
              label="玩家1队伍"
              :disabled="!teamsInitialized || launching"
            />
            <label v-if="attachedPackages.includes(trainingKitId)" class="seer-tab seer-tab--check">
              <input
                v-model="useDummy"
                type="checkbox"
                :disabled="!configurationReady || !!environment?.dummyIssue || launching"
              />
              对手使用训练沙包
            </label>
            <p v-if="environment?.dummyIssue" role="status">{{ environment.dummyIssue }}</p>
            <TeamLibrarySelect
              v-if="!useDummy"
              :delegate="teamSelectors[1]!"
              label="玩家2队伍（AI）"
              :disabled="!teamsInitialized || launching"
            />
            <router-link to="/team-builder" class="text-(--seer-light)">管理个人编队</router-link>
          </template>
        </div>

        <BattleOptionsEditor
          v-if="configurationReady"
          v-model:battle-config="battleConfig"
          v-model:timer-config="timerConfig"
          :environment-timer="environmentTimer"
          :environment-selection="environmentSelection || useDummy || format === 'doubles'"
        />

        <div v-if="configurationReady && (!environmentTimer || !environmentSelection)" class="preset-strip">
          <button class="seer-tab" @click="loadPreset('default')">默认配置</button>
          <button class="seer-tab" @click="loadPreset('fast')">快速对战</button>
          <button class="seer-tab" @click="loadPreset('competitive')">竞技模式</button>
          <button
            class="seer-tab"
            v-if="!environmentSelection && !useDummy && format === 'singles'"
            @click="loadPreset('teamSelection')"
          >
            团队选择测试
          </button>
        </div>
      </div>

      <!-- 对战控制区域 -->
      <div class="seer-command-deck">
        <button
          class="seer-btn seer-btn--hero"
          :aria-busy="loadingPhase !== null"
          @click="startLocalBattle"
          :disabled="!canStart"
        >
          {{ startLabel }}
        </button>

        <div v-if="errorMessage" role="alert" class="mt-4 p-3 text-(--seer-red)">
          {{ errorMessage }}
        </div>
      </div>
    </div>
    <SupportButton v-if="isStaticMode" />
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { seerSelect } from '@/components/seerSelect'
import BattleOptionsEditor from '@/components/battle/BattleOptionsEditor.vue'
import SupportButton from '@/features/support/SupportButton.vue'
import TeamLibrarySelect from '@/components/team/TeamLibrarySelect.vue'
import type { TeamLibraryDelegate } from '@/components/team/library'
import { battleOptions } from '@/services/battleConfiguration'
import { storeToRefs } from 'pinia'
import { ref, shallowRef, onBeforeUnmount, watch, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBattleStore } from '@/stores/battle'
import { usePlayerStore } from '@/stores/player'
import { usePetStorageStore } from '@/stores/petStorage'
import { useGameDataStore } from '@/stores/gameData'
import { useMatchmakingStore } from '@/stores/matchmaking'
import { useLocalBattleSetupStore } from '@/stores/localBattleSetup'
import { DEFAULT_TIMER_CONFIG, randomBattlePoolIssue } from '@arcadia-eternity/const'
import type { ManagedEnvironment, ManagedEnvironmentInstallation } from '@arcadia-eternity/protocol'

import { localEnvironmentRequest } from '@/features/content/localEnvironmentPackages'
import { listPlayableBrowserEnvironments, listBattlePackages } from '@/services/localContent'
import { trainingKitId, trainingOpponent } from '@/services/trainingKit'
import { LocalBattleSession, type LocalBattleEnvironment } from '@/services/localBattleSession'
import { beginMediaPriority } from '@/services/mediaPriority'
import { hasPreparedWebEnvironment } from '@/services/preparedWebEnvironment'
import { getDesktopApi, isStaticMode } from '@/utils/env'

const router = useRouter()
const route = useRoute()
const battleStore = useBattleStore()
const playerStore = usePlayerStore()
const petStorage = usePetStorageStore()
const dataStore = useGameDataStore()
const matchmaking = import.meta.env.VITE_STATIC_MODE === '1' ? null : useMatchmakingStore()
const errorMessage = ref<string | null>(null)
const loadingPhase = ref<'configuration' | 'battle' | null>('configuration')
watch(
  loadingPhase,
  (phase, _, cleanup) => {
    if (!isStaticMode && phase === 'configuration') cleanup(beginMediaPriority('critical'))
  },
  { immediate: true, flush: 'sync' },
)
const launching = computed(() => loadingPhase.value === 'battle')
const startLabel = computed(() => {
  if (matchmaking?.blocksOtherBattles) return '取消匹配后可开始本地对战'
  if (loadingPhase.value === 'configuration') return '正在准备本地内容…'
  if (loadingPhase.value === 'battle') return '正在启动对战引擎…'
  return format.value === 'doubles' ? '开始双打' : '开始本地对战'
})
const desktop = getDesktopApi()
const bundledWeb = hasPreparedWebEnvironment()
const hasEnvironmentLibrary = !!desktop?.localEnvironment || !desktop
interface EnvironmentChoice {
  id: string
  name: string
  available: boolean
  draftRevision?: string
  appliedDraftRevision?: string
}
const environmentChoices = shallowRef<EnvironmentChoice[]>([])
const packageChoices = shallowRef<Awaited<ReturnType<typeof listBattlePackages>>>([])
const attachedPackages = ref<string[]>([])
const packageError = ref('')
const preferDummy = ref(false)
watch(
  () => attachedPackages.value.includes(trainingKitId),
  selected => {
    preferDummy.value = selected
  },
)
function changeEnvironment() {
  attachedPackages.value = []
  void prepareConfiguration()
}
const setup = useLocalBattleSetupStore()
const { selectedEnvironmentId, playerTeamId, opponentTeamId, battleConfig, timerConfig } = storeToRefs(setup)
const configurationReady = ref(false)
const configurationError = ref('')
const canStart = computed(
  () =>
    configurationReady.value &&
    !poolIssue.value &&
    !loadingPhase.value &&
    !configurationError.value &&
    !matchmaking?.blocksOtherBattles,
)
const discovering = ref(false)
const showEnvironmentPicker = computed(
  () => !!desktop?.localEnvironment || (bundledWeb && discovering.value) || environmentChoices.value.length > 0,
)
const environment = shallowRef<LocalBattleEnvironment>()
const useDummy = computed({
  get: () => !!environment.value && !environment.value.dummyIssue && preferDummy.value,
  set: (selected: boolean) => {
    preferDummy.value = selected
  },
})
const randomTeams = computed(() => environment.value?.rules?.team?.randomPool !== undefined)
const format = computed(() => environment.value?.rules?.mechanics?.format ?? 'singles')
const poolIssue = computed(() => randomBattlePoolIssue(environment.value?.rules?.team))
const environmentTimer = computed(() => !!environment.value?.rules?.mechanics?.timer)
const environmentSelection = computed(() => !!environment.value?.rules?.mechanics?.teamSelection)
const usingPreviousVersion = computed(() => {
  const choice = environmentChoices.value.find(choice => choice.id === selectedEnvironmentId.value)
  const capturedDraft = environment.value?.draftRevision
  return !!capturedDraft && capturedDraft === choice?.appliedDraftRevision && capturedDraft !== choice.draftRevision
})
const localSession = shallowRef<LocalBattleSession>()
onBeforeUnmount(() => {
  const session = localSession.value
  localSession.value = undefined
  void session?.releaseConfiguration().catch(error => console.warn('本地对战清理失败', error))
})

const teamsInitialized = ref(false)
const availableTeams = computed(() => petStorage.teams.filter(team => team.pets.length > 0))
const teamChoices = computed(() =>
  availableTeams.value.map(team => ({
    id: team.id,
    name: team.name,
    size: team.pets.length,
  })),
)
const teamSelectors: TeamLibraryDelegate[] = [playerTeamId, opponentTeamId].map(selected => ({
  entries: teamChoices,
  selected,
}))

const initializeTeamSelection = () => {
  setup.reconcileTeams(availableTeams.value, petStorage.teams[petStorage.currentTeamIndex]?.id)
  teamsInitialized.value = true
}

function parseQueryBoolean(value: unknown): boolean {
  if (typeof value !== 'string') return false
  return value === '1' || value.toLowerCase() === 'true'
}

// 预设配置
const presets = {
  default: {
    battle: {
      showHidden: true,
      rngSeed: undefined,
      teamSelection: {
        enabled: false,
        mode: 'TEAM_SELECTION' as const,
        maxTeamSize: 6,
        minTeamSize: 1,
        allowStarterSelection: true,
        showOpponentTeam: false,
        teamInfoVisibility: 'HIDDEN' as const,
        timeLimit: 60,
      },
    },
    timer: {
      ...DEFAULT_TIMER_CONFIG,
    },
  },
  fast: {
    battle: {
      showHidden: true,
      rngSeed: undefined,
      teamSelection: {
        enabled: true,
        mode: 'TEAM_SELECTION' as const,
        maxTeamSize: 4,
        minTeamSize: 2,
        allowStarterSelection: true,
        showOpponentTeam: false,
        teamInfoVisibility: 'BASIC' as const,
        timeLimit: 30, // 快速模式：30秒选择
      },
    },
    timer: {
      ...DEFAULT_TIMER_CONFIG,
      enabled: true,
      turnTimeLimit: 15, // 快速模式：15秒每回合
      totalTimeLimit: 300, // 5分钟总时间
      animationPauseEnabled: false, // 不暂停动画
    },
  },
  competitive: {
    battle: {
      showHidden: false, // 竞技模式不显示隐藏信息
      rngSeed: undefined,
      teamSelection: {
        enabled: true,
        mode: 'TEAM_SELECTION' as const,
        maxTeamSize: 6,
        minTeamSize: 3,
        allowStarterSelection: true,
        showOpponentTeam: false,
        teamInfoVisibility: 'HIDDEN' as const,
        timeLimit: 90, // 竞技模式：90秒选择
      },
    },
    timer: {
      ...DEFAULT_TIMER_CONFIG,
      enabled: true,
      turnTimeLimit: 30, // 竞技模式：30秒每回合
      totalTimeLimit: 900, // 15分钟总时间
      animationPauseEnabled: true,
    },
  },
  teamSelection: {
    battle: {
      showHidden: true,
      rngSeed: undefined,
      teamSelection: {
        enabled: true,
        mode: 'TEAM_SELECTION' as const,
        maxTeamSize: 6,
        minTeamSize: 1,
        allowStarterSelection: true,
        showOpponentTeam: true,
        teamInfoVisibility: 'FULL' as const,
        timeLimit: 120, // 团队选择测试：2分钟选择
      },
    },
    timer: {
      ...DEFAULT_TIMER_CONFIG,
      enabled: false, // 团队选择测试模式不启用战斗计时器
    },
  },
}

const loadPreset = (presetName: keyof typeof presets) => {
  const {
    battle: { teamSelection, ...options },
    timer,
  } = presets[presetName]
  Object.assign(battleConfig.value, options)
  if (!environmentSelection.value) battleConfig.value.teamSelection = { ...teamSelection }
  if (!environmentTimer.value) Object.assign(timerConfig.value, timer)
}

async function readEnvironmentChoices() {
  if (desktop?.localEnvironment) {
    const snapshot = await localEnvironmentRequest<{
      selectedEnvironmentId?: string
      environments: ManagedEnvironment[]
      installations: ManagedEnvironmentInstallation[]
    }>({ action: 'snapshot' })
    const installations = new Map(
      snapshot.installations.filter(item => item.status === 'ready').map(item => [item.environmentId, item]),
    )
    const choices = snapshot.environments.map(({ document, revision }) => {
      const installed = installations.get(document.id)
      return {
        id: document.id,
        name: installed?.document.name ?? `${document.name}（未准备）`,
        available: !!installed,
        draftRevision: revision,
        appliedDraftRevision: installed?.draftRevision,
      }
    })
    return { choices, defaultId: snapshot.selectedEnvironmentId ?? choices.find(choice => choice.available)?.id }
  }
  if (!desktop) {
    const { entries, defaultId } = await listPlayableBrowserEnvironments()
    return {
      choices: entries.map(({ id, name }) => ({
        id,
        name,
        available: true,
      })),
      defaultId,
    }
  }
  return { choices: [], defaultId: undefined }
}

function prepareSandbox(session: LocalBattleSession) {
  return session.prepareSandbox(message => {
    if (localSession.value === session) configurationError.value = message
  })
}

async function prepareConfiguration({ discover = false, autoStart = false } = {}) {
  const previous = localSession.value
  const session = new LocalBattleSession()
  localSession.value = session
  loadingPhase.value = 'configuration'
  configurationReady.value = false
  configurationError.value = ''
  discovering.value = discover
  environment.value = undefined
  errorMessage.value = null
  const isCurrent = () => localSession.value === session && session.state !== 'disposed'

  if (!previous) dataStore.clearServerEnvironment()
  void previous?.dispose().catch(error => console.warn('本地对战清理失败', error))
  try {
    if (discover && hasEnvironmentLibrary) {
      const selection = await readEnvironmentChoices()
      if (!isCurrent()) return
      environmentChoices.value = selection.choices
      if (!desktop && selectedEnvironmentId.value) {
        const workspaceId = 'workshop:' + selectedEnvironmentId.value
        if (selection.choices.some(choice => choice.id === workspaceId)) selectedEnvironmentId.value = workspaceId
      }
      selectedEnvironmentId.value ??= selection.defaultId
      packageError.value = ''
      try {
        const packages = await listBattlePackages()
        if (!isCurrent()) return
        packageChoices.value = packages
      } catch (error) {
        if (!isCurrent()) return
        packageError.value = '读取附加包失败：' + (error as Error).message
      }
      discovering.value = false
    }
    const id = selectedEnvironmentId.value
    const choice = environmentChoices.value.find(item => item.id === id)
    if ((id && !choice?.available) || (desktop?.localEnvironment && !id)) {
      throw new Error('所选环境尚未准备')
    }

    // Let bootstrap's default catalog finish before projecting a per-battle catalog.
    if (desktop || bundledWeb || id) await dataStore.whenReady().catch(() => {})
    else await dataStore.whenReady()
    if (!isCurrent()) return
    const captured = await session.prepareContent(dataStore, id, [...attachedPackages.value])
    if (!isCurrent()) return
    await playerStore.initializePlayer()
    if (!isCurrent()) return
    environment.value = captured
    if (!teamsInitialized.value) initializeTeamSelection()
    configurationReady.value = true
    if (!poolIssue.value) await prepareSandbox(session)
  } catch (error) {
    if (isCurrent()) configurationError.value = (error as Error).message
  } finally {
    if (isCurrent()) {
      if (!teamsInitialized.value) initializeTeamSelection()
      loadingPhase.value = null
      discovering.value = false
    }
  }

  if (isCurrent() && autoStart && configurationReady.value) {
    await startLocalBattle()
  }
}

const startLocalBattle = async () => {
  const session = localSession.value
  if (!session || !canStart.value) return
  loadingPhase.value = 'battle'
  errorMessage.value = null

  try {
    if (!randomTeams.value && availableTeams.value.length === 0) {
      throw new Error('没有可用的队伍，请先在队伍编辑器中创建队伍')
    }

    function requireTeam(id: string, label: string) {
      if (randomTeams.value) return { name: '随机队伍', pets: [] }
      const team = availableTeams.value.find(item => item.id === id)
      if (!team) throw new Error(`请选择${label}的队伍`)
      for (const pet of team.pets) {
        if (!pet.name || !pet.species) {
          throw new Error(`${label}的精灵「${pet.name || '未命名'}」缺少名称或种族`)
        }
        if (!pet.skills?.length) throw new Error(`${label}的精灵「${pet.name}」未配置技能`)
      }
      return team
    }

    const player1Team = requireTeam(playerTeamId.value, '玩家1')
    const opponent = () => {
      if (useDummy.value) return trainingOpponent()
      const team = requireTeam(opponentTeamId.value, '玩家2')
      return { name: team.name + ' (AI)', team: team.pets }
    }
    const options = battleOptions(battleConfig.value, timerConfig.value)
    if (useDummy.value && !environmentSelection.value) options.teamSelection = undefined
    await session.start({ name: playerStore.name, team: player1Team.pets }, opponent(), options, {
      data: dataStore,
      battle: battleStore,
      navigate: () => router.push(format.value === 'doubles' ? '/battle' : '/battle?dev=true'),
    })
  } catch (error) {
    console.error('本地对战启动失败:', error)
    if (localSession.value === session && session.state !== 'disposed') {
      errorMessage.value = (error as Error).message
      loadingPhase.value = 'configuration'
      try {
        await prepareSandbox(session)
      } catch (cause) {
        if (localSession.value === session) configurationError.value = (cause as Error).message
      }
    }
  } finally {
    if (localSession.value === session) loadingPhase.value = null
  }
}
watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'LocalBattle') return
    if (hasEnvironmentLibrary && typeof route.query.environment === 'string') {
      selectedEnvironmentId.value = route.query.environment
    }
    void prepareConfiguration({ discover: true, autoStart: parseQueryBoolean(route.query.autoStart) })
  },
  { immediate: true },
)
</script>

<style scoped>
.local-stage {
  min-height: 100%;
  box-sizing: border-box;
  padding-block: 16px;
}
.local-stage::before {
  mask-image: linear-gradient(#0002, #0004 58%, #0002);
}
.local-setup {
  width: min(96%, 920px);
  margin-inline: auto;
}
.seer-title {
  padding: 20px 12px;
}
.setup-grid {
  display: grid;
  gap: 14px;
  margin-inline: clamp(8px, 2vw, 24px);
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}
.setup-grid > :first-child,
.preset-strip {
  grid-column: 1 / -1;
}
.preset-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.seer-command-deck .seer-btn {
  min-width: 200px;
}
@media (min-width: 780px) {
  .setup-grid.paired {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .setup-grid :deep(.basic-options) {
    grid-column: 1 / -1;
  }
}
</style>

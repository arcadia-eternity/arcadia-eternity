<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import StageBanner from './StageBanner.vue'
import ItemIcon from './ItemIcon.vue'
import { eventOptionIcon } from './itemArt'
import ExpeditionImage from './ExpeditionImage.vue'
import { computed, inject, ref, watch, watchPostEffect } from 'vue'
import {
  encounterLevel,
  expeditionTeam,
  newlyLearnedMoves,
  roadWindow,
  standardLength,
  type ExpeditionContent,
  type Journey,
} from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import { useGameDataStore } from '@/stores/gameData'
import { ArrowRightBold, Close, Present, Guide, WarningFilled, Tickets } from '@element-plus/icons-vue'
import { skillName, emblemName, stats } from './labels'
import RoadVignette from './RoadVignette.vue'
import { eventScene, starMessages, storyCue, objectiveText, journeyBackdrop } from './roadScene'
import ArchiveButton from './ArchiveButton.vue'
import { forcedExpeditionEvent } from './expeditionConsole'
import ExpeditionParty from './ExpeditionParty.vue'
import BattleLineup from './BattleLineup.vue'
import EventEffort from './EventEffort.vue'
import ExpeditionSelection from './ExpeditionSelection.vue'
import JourneyTeam from './JourneyTeam.vue'
import RoutePreview from './RoutePreview.vue'
const props = defineProps<{
  content: ExpeditionContent
  current: Journey
  busy?: boolean
  recalling?: boolean
  supplyOpen?: boolean
}>()
const emit = defineEmits<{ change: [next: Journey]; leaveSupply: [] }>()
const data = useGameDataStore()
const world = props.content.world!
const run = computed(() => props.current.run)
const team = computed(() => expeditionTeam(props.content, run.value))
const forcedEvent = inject(forcedExpeditionEvent, undefined)
const road = computed(() => roadWindow(props.content, props.current, forcedEvent?.value))
const reveal = computed(() => road.value.revealEnemies)
const forecast = computed(() => road.value.forecast)
const event = computed(() => road.value.merchant ?? road.value.event)
const preparing = ref<string>()
const backOption = computed(() => {
  const options = event.value?.options
  return options?.length === 2 ? options.find(o => o.returnToRoot) : undefined
})
const fight = computed(() =>
  event.value?.options.find(o => o.lineup && (o.key === preparing.value || backOption.value)),
)
const effortChoices = computed(
  () =>
    event.value?.options.flatMap(o =>
      o.effort && road.value.actions.canExecute(eventAction(o.key)) ? [{ key: o.key, ...o.effort }] : [],
    ) ?? [],
)
const effortEntry = computed(() => event.value?.options.find(o => o.key === effortChoices.value[0]?.key))
const effortPass = computed(() => {
  const options = event.value?.options
  return options?.every(o => o.effort || o.returnToRoot || o.key === 'pass')
    ? options.find(o => o.key === 'pass')
    : undefined
})
const effortBack = computed(() => event.value?.options.find(o => o.returnToRoot))
const pickingEffort = computed(
  () => effortEntry.value && (effortPass.value || preparing.value === effortEntry.value.key),
)
function leaveEffort() {
  if (effortBack.value) act(eventAction(effortBack.value.key))
  else preparing.value = undefined
}
function cancelEvent() {
  if (fight.value) leaveLineup()
  else if (pickingEffort.value && (effortBack.value || !effortPass.value)) leaveEffort()
  else eventDismissed.value = true
}
function pickOption(key: string) {
  const option = event.value?.options.find(o => o.key === key)
  if (option?.effort || (option?.lineup && run.value.team.filter(m => m.hp > 0).length > 1)) preparing.value = key
  else act(eventAction(key))
}
function leaveLineup() {
  if (backOption.value) act(eventAction(backOption.value.key))
  else preparing.value = undefined
}
const eventAfterSupply = computed(() => props.supplyOpen && !!event.value)
const contract = computed(() => road.value.contract)
const showFinale = computed(() => reveal.value || (run.value.story === 'stargazer' && run.value.wins >= 56))
const cue = computed(() => storyCue(run.value.story, run.value.wins))
const omen = computed(() => {
  const frame = cue.value
  const story = forecast.value
  if (!frame || !story.hint) return
  const index = story.finale ? run.value.wins + story.finale.length - standardLength : -1
  const stop = story.finale?.[index]
  return {
    scene: { ...frame.scene, species: showFinale.value ? stop?.roster[0] : undefined },
    title: stop?.location ?? story.title ?? '沿途异象',
    text: showFinale.value ? frame.line : frame.anonymous,
    lines: starMessages(run.value),
  }
})
const managing = ref(false)
const inspected = ref<string>()
const preferredMove = ref<string>()
function manage(id?: string, move?: string) {
  inspected.value = id
  preferredMove.value = move
  managing.value = true
}
const chipOwner = ref('')
const eventDismissed = ref(false)
const eventDialog = ref<HTMLDialogElement>()
watch(eventDialog, dialog => dialog?.showModal(), { flush: 'post' })

watch([() => event.value?.id, () => run.value.wins, () => forcedEvent?.value], () => {
  preparing.value = undefined
  chipOwner.value = ''
  eventDismissed.value = false
})
const chipMenus = computed(() =>
  run.value.team.flatMap((member, index) => {
    const count = event.value?.options.filter(o => o.chip?.member === member.id).length
    return count ? [{ member, index, count }] : []
  }),
)
const visibleOptions = computed(() =>
  event.value?.options.filter(o =>
    chipOwner.value ? o.chip?.member === chipOwner.value : !o.chip && (!o.effort || o === effortEntry.value),
  ),
)
const kinds = { wild: '野生', trainer: '训练师', leader: '首领', champion: '守关', final: '终局' }
const selectedRoute = ref('')
const offer = computed(() =>
  road.value.offers.length === 1 ? road.value.offers[0] : road.value.offers.find(o => o.key === selectedRoute.value),
)
const hasInvitation = computed(() => road.value.offers.some(o => o.invitation))
const invitationBackdrop = computed(() => {
  const invitation = offer.value?.invitation
  const scene = invitation && eventScene(invitation.id).backdrop
  return scene && battleScene(mediaEnvironment(), 'background', scene)
})
function wildPair(stop: (typeof road.value.offers)[number]['stop']) {
  return stop.kind === 'wild' && stop.roster.length === 2
}
const doubles = computed(() => !event.value && !!offer.value && wildPair(offer.value.stop))
const canStart = computed(() => !props.recalling && !showEvent.value && (event.value || offer.value))
function startBattle() {
  if (!canStart.value) return
  if (eventAfterSupply.value) emit('leaveSupply')
  else if (event.value) eventDismissed.value = false
  else if (offer.value) act(road.value.proceed(offer.value.key))
}
function eventAction(key: string) {
  return road.value.merchant ? road.value.visitMerchant(key) : road.value.choose(key)
}
type RoadAction = Parameters<typeof road.value.actions.execute>[0]
function manageAction(action: RoadAction) {
  const { equip, replaceNewMove } = road.value
  const changesSkill = action.id === equip.id || action.id === replaceNewMove.id
  if (!act(action) || !changesSkill) return
  const [member, move] = action.args
  if (typeof member === 'string' && typeof move === 'string') {
    handledSkills.value.add(member + '/' + move)
  }
  managing.value = false
}
function act(action: RoadAction) {
  const { actions } = road.value
  if (actions.canExecute(action)) {
    actions.execute(action)
    emit('change', actions.checkpoint.state)
    return true
  }
  return false
}
const evolutions = computed(() =>
  (run.value.report?.growth ?? []).flatMap(({ from, species }) => (from ? [{ from, species }] : [])),
)
const skillCards = computed(() =>
  run.value.team.flatMap(member =>
    newlyLearnedMoves(run.value, member).map(move => ({
      member,
      move,
      equipped: member.skills.includes(move),
      ...road.value.moveOptions(member, move),
    })),
  ),
)
// A projected road behind the supply screen is not yet a playable turn.
const delivery = ref<{ serial: number; wins: number; label: string }>()
const airDrop = computed(() => {
  const e = event.value
  if (
    e?.id !== 'airdrop' ||
    forcedEvent?.value ||
    e.options.length !== 1 ||
    e.options[0].key !== 'stock' ||
    skillCards.value.length
  )
    return
  return e.options[0]
})
const showEvent = computed(
  () => !props.recalling && !props.supplyOpen && !!event.value && !eventDismissed.value && !airDrop.value,
)
let claimed: typeof road.value | undefined
watchPostEffect(() => {
  const parcel = airDrop.value
  if (!parcel || props.busy || props.recalling || props.supplyOpen || managing.value) return
  const { serial, wins } = run.value
  const window = road.value
  if (claimed === window) return
  if (act(eventAction(parcel.key))) {
    claimed = window
    delivery.value = { serial, wins: wins + 1, label: parcel.label }
  }
})
const passingChick = ref(false)
watch(
  () =>
    run.value.visit?.id === 'sand-arena' &&
    run.value.visit.choice === 'pass' &&
    run.value.visit.wins === run.value.wins,
  (passing, _, onCleanup) => {
    passingChick.value = passing
    if (passing) {
      const timer = setTimeout(() => (passingChick.value = false), 4800)
      onCleanup(() => clearTimeout(timer))
    }
  },
)
const dismissedBubbles = ref(new Set<string>())
const handledSkills = ref(new Set<string>())
watch([() => run.value.serial, () => run.value.wins], () => {
  dismissedBubbles.value = new Set()
  handledSkills.value = new Set()
})
const bubbles = computed(() => {
  const rows: {
    key: string
    title: string
    species?: string
    text?: string
    moves?: typeof skillCards.value
  }[] = []
  if (
    delivery.value?.serial === run.value.serial &&
    delivery.value.wins === run.value.wins &&
    run.value.visit?.id === 'airdrop'
  )
    rows.push({ key: 'airdrop', title: '克里普特送来空投', text: delivery.value.label })
  if (passingChick.value)
    rows.push({
      key: 'passing-chick',
      title: '看来你俩顺路。',
      text: '你绕过了售票窗口。那只稚壳鸡也绕过了售票窗口。',
      species: 'pet_zhikejji',
    })
  for (const member of run.value.team) {
    const learned = skillCards.value.filter(card => card.member.id === member.id)
    const moves = learned.filter(card => !handledSkills.value.has(member.id + '/' + card.move))
    const hasPendingMove = moves.some(card => !card.equipped && (card.equip || card.replace.length))
    if (moves.length && (moves.length === learned.length || hasPendingMove))
      rows.push({
        key: 'skills/' + member.id,
        title: member.name + ' 学会新技能',
        species: member.species,
        moves,
      })
  }
  for (const [i, { from, species }] of evolutions.value.entries()) {
    rows.push({ key: 'evolution/' + i, title: world.name(from) + ' 进化为 ' + world.name(species), species })
  }
  const report = run.value.report
  if (report && !props.supplyOpen && !run.value.wins) {
    const itemCount = Object.values(report.items ?? {}).reduce((sum, count) => sum + count, 0)
    const loot = [
      ...(report.trainerEgg ? [world.name(props.content.family(report.trainerEgg).starter) + '精元蛋 × 1'] : []),
      ...(report.friendshipCandy ?? []).map(id => world.name(props.content.family(id).starter) + '糖果 × 1'),
      ...(itemCount ? ['道具 × ' + itemCount] : []),
      ...(report.income > 0 ? ['赛尔豆 +' + report.income] : []),
      ...(report.hatched.length ? ['孵化 ' + report.hatched.length + ' 只精灵'] : []),
      ...(Object.values(report.tickets).some(Boolean)
        ? ['抽奖券 × ' + Object.values(report.tickets).reduce((a, b) => a + b, 0)]
        : []),
    ]
    if (loot.length) rows.push({ key: 'loot', title: '战后收获', text: loot.join(' · ') })
  }
  return rows.filter(row => !dismissedBubbles.value.has(row.key))
})
function dismissBubble(key: string) {
  dismissedBubbles.value.add(key)
}
</script>
<template>
  <div class="exp-dock itinerary seer-window seer-window--metal seer-scroll">
    <header>
      <StageBanner :battle="run.wins + 1" />
      <strong>{{ forecast.title ?? offer?.region }}</strong>
      <div class="route-actions">
        <ArchiveButton :content="content" :profile="current.profile" :run="run" compact /><ArchiveButton
          statistics
          :attempts="current.attempts"
          :content="content"
          :profile="current.profile"
          :run="run"
          compact
        />
        <button class="seer-btn seer-btn--clear" :disabled="recalling" @click="manage()"><Tickets />整备队伍</button>
      </div>
      <div
        class="road-progress seer-meter"
        :style="{ '--value': (100 * run.wins) / standardLength + '%' }"
        aria-hidden="true"
      ></div>
    </header>
    <JourneyTeam
      v-if="managing && preferredMove"
      :content="content"
      :current="current"
      :road="road"
      :doubles="doubles"
      :initial-member="inspected"
      :initial-move="preferredMove"
      @act="manageAction"
      @close="managing = false"
    />
    <ExpeditionSelection v-else-if="managing" title="整备队伍" @close="managing = false">
      <JourneyTeam
        :content="content"
        :current="current"
        :road="road"
        :doubles="doubles"
        :initial-member="inspected"
        @act="manageAction"
      />
    </ExpeditionSelection>
    <div class="itinerary-body seer-scroll">
      <ExpeditionParty compact :run="run" :team="team" :doubles="doubles" :disabled="recalling" @select="manage" />
      <slot />
      <TransitionGroup v-if="!recalling" tag="ul" name="battle-notice" appear class="notice-list" aria-label="战后提醒">
        <li v-for="bubble in bubbles" :key="bubble.key" class="notice-bubble">
          <div class="bubble-heading">
            <PetIcon
              v-if="bubble.species"
              class="skill-portrait"
              :species="data.getSpecies(bubble.species)"
              aria-hidden="true"
            />
            <Present v-else aria-hidden="true" />
            <div role="status">
              <strong>{{ bubble.title }}</strong>
              <small v-if="bubble.text">{{ bubble.text }}</small>
            </div>
          </div>
          <SeerButton
            variant="glass"
            class="dismiss-bubble exp-action"
            aria-label="忽略这条提醒"
            @click="dismissBubble(bubble.key)"
          >
            <Close aria-hidden="true" />
          </SeerButton>
          <ul v-if="bubble.moves">
            <li v-for="card in bubble.moves" :key="card.move">
              <span>{{ skillName(card.move) }}</span>
              <small v-if="card.equipped">已装备</small>
              <SeerButton
                variant="glass"
                class="exp-action"
                v-else-if="card.equip || card.replace.length"
                :aria-label="(card.equip ? '装备 ' : '替换为 ') + skillName(card.move)"
                @click="manage(card.member.id, card.move)"
              >
                {{ card.equip ? '装备' : '换招' }}
              </SeerButton>
            </li>
          </ul>
        </li>
      </TransitionGroup>

      <RoadVignette v-if="omen" v-bind="omen" :key="run.wins" data-testid="expedition-omen" />
      <div
        v-if="(reveal || run.story === 'stargazer') && (forecast.warning || (!omen && forecast.hint))"
        class="warning"
      >
        <p><WarningFilled />{{ forecast.warning ?? forecast.hint }}</p>
        <details v-if="forecast.mechanics?.length">
          <summary>终章机制</summary>
          <ul>
            <li v-for="text in forecast.mechanics" :key="text">{{ text }}</li>
          </ul>
        </details>
      </div>
      <ol v-if="forecast.finale" class="finale" aria-label="终章行程">
        <li
          v-for="(stop, i) in forecast.finale"
          :key="stop.id"
          :aria-current="standardLength - forecast.finale.length + i === run.wins ? 'step' : undefined"
          :class="{ passed: standardLength - forecast.finale.length + i < run.wins }"
        >
          <PetIcon
            v-if="showFinale"
            aria-hidden="true"
            :species="data.getSpecies(stop.roster[0])"
            :id="data.getSpecies(stop.roster[0])?.num"
          />
          <span
            >{{ standardLength - forecast.finale.length + i + 1 }} · {{ stop.location }}
            <small v-if="showFinale">{{ stop.roster.map(world.name).join('、') }} Lv.{{ stop.level }}</small></span
          >
        </li>
      </ol>
      <section v-if="road.passengers !== undefined || road.reunionPhoto" class="brothers" role="status">
        <ExpeditionImage
          v-for="n in 5"
          :key="n"
          asset="seahorse"
          alt=""
          :class="{ absent: n > (road.passengers ?? 5) }"
        />
        <span v-if="road.reunionPhoto">向导寄来的团聚合照</span>
        <span v-else>
          海马五兄弟 · {{ road.passengers }} / 5<span v-if="road.passengers === 5"> · 狂暴漩涡团聚</span>
        </span>
      </section>
      <section v-if="contract" class="contract" aria-label="委托进度">
        <h3><Guide />第 {{ contract.stage.at + 1 }} 战 · {{ contract.stage.location }}</h3>
        <span v-if="reveal">{{ contract.stage.roster.map(world.name).join('、') }}</span>
        <span v-if="reveal && contract.stage.recruit">招募 · {{ world.name(contract.stage.recruit) }}</span>
        <SeerButton
          variant="glass"
          class="exp-action"
          v-if="!recalling && contract.stage.optional && !contract.arrived"
          @click="act(road.cancelContract())"
        >
          取消追踪
        </SeerButton>
      </section>
      <div v-if="road.offers.length > 1 && !event" class="route-cards" role="group" aria-label="选择路线">
        <button
          v-for="o in road.offers"
          class="seer-slot"
          :key="o.key"
          type="button"
          :aria-pressed="offer?.key === o.key"
          @click="selectedRoute = o.key"
        >
          <template v-if="o.invitation">
            <b>邀战 · {{ world.name(o.stop.roster[0]) }}</b>
            <small>{{ o.invitation.detail }}</small>
          </template>
          <template v-else>
            <b>
              <ItemIcon :icon="eventOptionIcon('route', { key: 'map' })" /> {{ hasInvitation ? '野战' : o.region }} ·
              {{ o.stop.location }}
              <strong v-if="wildPair(o.stop)">双打</strong>
            </b>
            <small v-if="reveal"
              >{{ o.stop.roster.map(world.name).join('、') }} Lv.{{ encounterLevel(run, o.stop) }}</small
            >
            <small v-if="o.trial" class="trial-hint">{{ o.trial.hint }}</small>
            <small v-if="reveal && o.preview && !o.stop.invitation && !hasInvitation"
              >首领 · {{ world.name(o.preview.roster[0]) }}</small
            >
          </template>
        </button>
      </div>
      <section class="next-battle" aria-label="下一战">
        <dialog
          v-if="showEvent && event"
          ref="eventDialog"
          class="event-dialog seer-scroll"
          :aria-label="event.title"
          @cancel.prevent="cancelEvent"
        >
          <RoadVignette
            interactive
            fullscreen
            show-options-immediately
            class="event"
            :class="{ 'picking-lineup': fight || pickingEffort }"
            aria-label="事件对白"
            :key="
              event.id === 'evolution-limit' ? event.id : JSON.stringify([event.id, run.eventPage?.path, event.title])
            "
            :scene="
              eventScene(event.id, event.speaker, event.location, run.path?.at(-1), run.eventPage?.path.at(-1), {
                team,
                visit: run.visit,
                wins: run.wins,
              })
            "
            :title="event.title"
            :text="event.text"
            :cast="event.cast"
            :speaker-name="event.speaker ? world.name(event.speaker) : undefined"
            data-testid="expedition-event-dialogue"
          >
            <template #conditions>
              <strong
                v-if="contract?.id === event.id && contract.arrived && contract.stage.objective"
                class="condition"
              >
                {{ objectiveText(run, contract.stage.objective) }}
              </strong>
            </template>
            <BattleLineup
              v-if="fight?.lineup"
              :key="fight.key"
              :run="run"
              :lineup="fight.lineup"
              :back-label="backOption?.label ?? '返回'"
              :busy="busy"
              @back="leaveLineup"
              @confirm="act(road.choose(fight.key, $event))"
            />
            <EventEffort
              v-else-if="pickingEffort"
              :run="run"
              :choices="effortChoices"
              :busy="busy"
              :detail="event.id === 'fire-kiln' || !effortPass ? effortEntry?.detail : undefined"
              @confirm="act(eventAction($event))"
            >
              <SeerButton
                variant="glass"
                class="exp-action"
                v-if="effortBack || !effortPass"
                :disabled="busy"
                @click="leaveEffort"
              >
                {{ effortBack?.label ?? '返回' }}
              </SeerButton>
              <SeerButton
                variant="glass"
                class="exp-action"
                v-if="effortPass"
                :disabled="busy"
                @click="act(eventAction(effortPass.key))"
              >
                {{ effortPass.label }}
              </SeerButton>
            </EventEffort>
            <div v-else :key="chipOwner" class="exp-options">
              <button v-if="chipOwner" class="chip-back seer-btn seer-btn--clear" @click="chipOwner = ''">
                <ItemIcon :icon="eventOptionIcon(event.id, { key: 'leave' })" />
                {{ event.id === 'camp' ? '返回营地选项' : '返回奖品选项' }}
              </button>
              <template v-else>
                <button
                  class="seer-slot"
                  v-for="menu in chipMenus"
                  :key="menu.member.id"
                  @click="chipOwner = menu.member.id"
                >
                  <ItemIcon :icon="{ asset: 'items-200207' }" />
                  {{ menu.index + 1 }} · {{ menu.member.name }} Lv.{{ menu.member.level }}
                  <small>选择芯片 · {{ menu.count }}</small>
                </button>
              </template>
              <button
                v-for="option in visibleOptions"
                :key="option.key"
                :class="
                  event.id === 'camp' && option.key === 'leave'
                    ? 'seer-btn seer-btn--reflect seer-btn--gold'
                    : 'seer-slot'
                "
                :disabled="!road.actions.canExecute(eventAction(option.key))"
                @click="pickOption(option.key)"
              >
                <ItemIcon :class="{ 'chip-icon': option.chip }" :icon="eventOptionIcon(event.id, option)" />
                {{ option.label }}<small v-if="option.skill">{{ skillName(option.skill) }}</small
                ><small v-if="option.emblem">{{ emblemName(option.emblem) }}</small
                ><small v-if="option.detail && option.detail !== event.text">{{ option.detail }}</small>
              </button>
            </div>
          </RoadVignette>
        </dialog>
        <RoutePreview
          v-if="offer && !event"
          :scene="journeyBackdrop(offer.stop.region, offer.stop.location)"
          :region="offer.region"
          :location="offer.stop.location"
          :doubles="doubles"
          :class="{ 'invitation-fork': hasInvitation }"
          :backdrop="invitationBackdrop || undefined"
          :opponents="reveal || offer.invitation ? offer.stop.roster : undefined"
        >
          <template v-if="offer.invitation" #heading
            >{{ offer.invitation.title }} · Lv.{{ encounterLevel(run, offer.stop) }}</template
          >
          <b v-if="offer.invitation">{{ offer.invitation.text }}</b>
          <template v-else>
            <b v-if="reveal"
              >{{
                offer.stop.invitation ? '邀战' : offer.stop.kind === 'trainer' ? offer.stop.id : kinds[offer.stop.kind]
              }}<template v-if="!offer.secondScan">　{{ offer.stop.roster.map(world.name).join('、') }}</template
              >　Lv.{{ encounterLevel(run, offer.stop) }}</b
            >
            <small
              v-if="
                reveal &&
                road.offers.length > 1 &&
                offer.preview &&
                road.offers.every(option => !option.stop.invitation)
              "
              >首领 · {{ world.name(offer.preview.roster[0]) }}</small
            >
            <template v-for="(scan, i) in [offer.scan, offer.secondScan]" :key="i">
              <small v-if="scan" class="scan">
                <strong v-if="offer.secondScan">{{ world.name(offer.stop.roster[i]) }}</strong>
                <span v-if="scan.every(row => row.best === undefined)" class="uncollected">未收藏</span>
                <span
                  v-for="row in scan"
                  :key="row.stat"
                  :class="{ improved: row.improves }"
                  :title="row.best === undefined ? undefined : '收藏最高 ' + row.best"
                  >{{ stats[row.stat] }}{{ row.value }}{{ row.improves ? '↑' : '' }}</span
                >
              </small>
            </template>
            <small v-if="offer.trial && road.offers.length === 1" class="trial-hint">{{ offer.trial.hint }}</small>
            <small v-if="offer.scout">{{ offer.scout }}</small>
            <small v-if="offer.stop.region === 'water' && road.passengers === 1">护送目的地 · 狂暴漩涡</small>
            <small v-if="offer.scouted?.length"
              >探路 ·
              {{
                offer.scouted
                  .map(p => '第 ' + p.battle + ' 战 ' + p.location + (reveal ? ' ' + world.name(p.species) : ''))
                  .join('　')
              }}</small
            >
            <small v-if="reveal && offer.clue"
              >第 {{ offer.clue.battle }} 战 · {{ offer.clue.location }}有{{
                world.name(offer.clue.species)
              }}的踪迹</small
            >
            <small v-else-if="reveal && offer.stop.invitation">战胜后招募</small>
            <small v-if="reveal && contract?.arrived && !contract.stage.optional">{{ contract.stage.detail }}</small>
            <small v-if="contract?.arrived && !contract.stage.optional && contract.stage.objective" class="condition">
              {{ objectiveText(run, contract.stage.objective) }}
            </small>
          </template>
        </RoutePreview>
        <SeerButton
          v-if="!showEvent"
          variant="reflect"
          tone="gold"
          class="start-next"
          :disabled="!canStart"
          @click="startBattle"
        >
          {{
            eventAfterSupply
              ? '结束补给'
              : event?.id === 'visiting-merchant'
                ? '拜访巡回商人'
                : (event?.title ?? '下一战')
          }}
          <ArrowRightBold />
        </SeerButton>
      </section>
    </div>
  </div>
</template>
<style scoped>
.itinerary {
  grid-template-rows: auto minmax(0, 1fr);
}
.itinerary-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 3px;
}
.itinerary-body > * {
  flex: none;
}
.next-battle {
  margin-top: auto;
  display: grid;
  gap: 8px;
}

.itinerary-body .next-battle:has(.path-choice) {
  flex: 1 0 auto;
  grid-template-rows: 1fr auto;
}
.route-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  flex: 1 0 auto;
}
.route-actions .seer-btn {
  margin-inline-start: auto;
}
.road-progress {
  flex: 0 0 100%;
  height: 7px;
  mask: repeating-linear-gradient(105deg, #000 0 13px, transparent 13px 16px);
}
.itinerary header strong {
  font: 1.12em var(--seer-title);
}
.itinerary header .seer-btn {
  min-height: 40px;
}
.event-dialog {
  position: fixed;
  inset: 0;
  margin: 0;
  padding: 0;
  border: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  color: white;
  background: #081d38;
}
.start-next {
  font: 1.38em var(--seer-title);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.5em;
  min-height: 44px;
}
.trial-hint {
  color: #ffdf92;
  white-space: normal;
  line-height: 1.4;
}
.route-cards {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
}
.route-cards button {
  justify-items: start;
  text-align: left;
  white-space: normal;
}
.notice-list {
  position: relative;
  display: grid;
  gap: 0.45em;
  width: min(100%, 28em);
  margin: 0;
  padding: 0;
  list-style: none;
}
.notice-list:empty {
  display: none;
}
.notice-bubble {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.2em 0.5em;
  align-self: start;
  width: 100%;
  padding: 0.35em 0.65em;
  border: 1px solid #296076;
  border-radius: 5px;
  background: #030c19;
}
.bubble-heading,
.notice-bubble li {
  display: flex;
  align-items: center;
  gap: 0.55em;
  overflow-wrap: anywhere;
}
.notice-bubble small {
  display: block;
  color: #c4d9e7;
}
.notice-bubble ul {
  grid-column: 1 / -1;
  margin: 0;
  padding: 0;
  list-style: none;
}
.notice-bubble li {
  justify-content: space-between;
  padding: 0.2em 0;
}
.notice-bubble button {
  padding-inline: 0.6em;
  flex: none;
}
.notice-bubble .dismiss-bubble {
  display: grid;
  place-items: center;
  background: transparent;
  border-color: transparent;
}
.battle-notice-enter-active {
  transition:
    opacity 200ms ease-out,
    transform 240ms cubic-bezier(0.2, 0.7, 0.3, 1);
}
.battle-notice-move {
  transition: transform 190ms ease-out;
}
.battle-notice-leave-active {
  position: absolute;
  inset-inline-start: 0;
  pointer-events: none;
  transition:
    opacity 120ms ease-in,
    transform 120ms ease-in;
}
.battle-notice-enter-from {
  opacity: 0;
  transform: translateY(-6px) scale(0.985);
}
.battle-notice-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
@media (prefers-reduced-motion: reduce) {
  .battle-notice-enter-active,
  .battle-notice-move,
  .battle-notice-leave-active {
    transition: none;
  }
  .battle-notice-enter-from,
  .battle-notice-leave-to {
    transform: none;
  }
}
.skill-portrait {
  width: 2.3em;
  height: 2.3em;
}
.itinerary-body :deep(.vignette) {
  border-radius: 12px;
}
.brothers {
  display: flex;
  align-items: center;
  gap: 0.2em;
  color: var(--battle-cyan);
}
.brothers img {
  height: min(2.1em, 8cqw);
  width: min(2.1em, 8cqw);
  object-fit: cover;
  border-radius: 50%;
  background: #44749396;
  border: 1px solid;
}
.brothers img:last-of-type {
  margin-right: 0.45em;
}
.brothers .absent {
  filter: brightness(0.2);
  opacity: 0.48;
}
.itinerary header button {
  display: flex;
  align-items: center;
  gap: 0.35em;
}
.scan {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.55em;
  line-height: 1.5;
  color: var(--seer-text);
}
.scan > span {
  white-space: nowrap;
}
.itinerary .path-choice.invitation-fork {
  min-height: clamp(96px, 16cqh, 180px);
}
.scan .uncollected {
  color: #fff;
  font-weight: 700;
}
.scan .improved {
  padding-inline: 0.25em;
  border-radius: 0.25em;
  background: var(--battle-gold);
  color: var(--battle-void);
  font-weight: 800;
  text-shadow: none;
}
.warning p,
.contract h3,
.finale li {
  display: flex;
  align-items: center;
  gap: 6px;
}
svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
}
.warning,
.contract {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.warning {
  font-size: 0.93em;
}
.warning p {
  color: #ffe997;
  flex: 1 1 65%;
}
.warning details[open] {
  flex: 1 0 100%;
}
.warning summary {
  width: fit-content;
  cursor: pointer;
  color: var(--battle-cyan);
  padding: 6px;
}
.warning ul {
  list-style: disc;
  padding-left: 1.4em;
}
.contract {
  background: #041b2d;
  padding: 0.7em 1em;
  border-left: 0.25em solid var(--battle-gold);
}
.contract h3,
.condition {
  color: var(--battle-gold);
  font-weight: 800;
}
.event .exp-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15em), 1fr));
  align-items: stretch;
  margin-top: 0.65em;
  gap: 8px;
}
@media (orientation: landscape) and (max-height: 520px) {
  .event.picking-lineup {
    grid-template-rows: minmax(48px, 1fr) auto;
  }
  .event.picking-lineup :deep(.portraits) {
    min-height: 0;
  }
  .event.picking-lineup :deep(.dialogue) {
    padding: 6px 12px;
  }
  .event.picking-lineup :deep(.dialogue-copy) {
    padding: 8px 12px;
  }
}
.event .exp-options button {
  grid-template-columns: auto minmax(0, 1fr);
  justify-items: start;
  align-content: center;
  column-gap: 0.5em;
  min-height: 44px;
  white-space: normal;
  padding: 0.5em 0.9em;
  text-align: left;
}
.event .item-art {
  grid-column: 1;
  grid-row: 1 / span 4;
}
.event .exp-options small {
  grid-column: 2;
  color: var(--seer-green);
}
.event .chip-icon {
  height: 3em;
  width: 3em;
}
.event button.chip-back {
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: center;
  grid-column: 1/-1;
}
.finale {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  font-size: 0.85em;
}
.finale li {
  padding: 5px;
}
.finale li[aria-current] {
  background: #134c64;
  border-radius: 8px;
  color: var(--battle-gold);
}
.finale .pet-icon {
  width: 3em;
  height: 3em;
  flex: none;
}
.passed {
  opacity: 0.6;
}
@supports not (container-type: size) {
  @media (max-width: 779px) {
    .itinerary-body {
      overflow: visible;
      overscroll-behavior: auto;
    }
  }
}
@container (width < 780px) {
  /* In the stacked layout the whole page scrolls as one. */
  .itinerary-body {
    overflow: visible;
    overscroll-behavior: auto;
  }
  .finale {
    grid-template-columns: 1fr 1fr;
  }
  .finale li {
    padding: 3px;
  }
  .finale .pet-icon {
    width: 2.35em;
    height: 2.35em;
  }
  .event .exp-options {
    margin-top: 0.5em;
    gap: 6px;
  }
}
@container (width < 480px) {
  .itinerary header strong {
    display: none;
  }
}
</style>

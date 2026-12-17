<script setup lang="ts">
import { computed, ref } from 'vue'
import { learnable, roadWindow, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import { skillName, rewardName, skillUpgrades } from './labels'
const props = defineProps<{ content: ExpeditionContent; current: Journey }>()
const emit = defineEmits<{ change: [next: Journey] }>()
const data = useGameDataStore()
const world = props.content.world!
const run = computed(() => props.current.run)
const road = computed(() => roadWindow(props.content, props.current))
const index = ref(0)
const picked = ref('')
const member = computed(() => run.value.team[index.value])
const moves = computed(() => learnable(props.content, props.current, member.value))
const managing = ref(false)
const item = props.content.rewards.item
const inactive = computed(() =>
  [...new Set(Object.values(member.value.gems).flat())].filter(s => !member.value.skills.includes(s)),
)
const kinds = { wild: '野生', trainer: '训练师', leader: '首领', champion: '守关', final: '终局' }
function act(action: Parameters<typeof road.value.actions.execute>[0]) {
  const { actions } = road.value
  if (actions.canExecute(action)) {
    actions.execute(action)
    emit('change', actions.checkpoint.state)
  }
}
function selectMember(i: number) {
  index.value = i
  picked.value = ''
}
function replaceMove(skill: string) {
  act(road.value.replace(member.value.id, picked.value, skill))
  picked.value = ''
}
</script>
<template>
  <div class="exp-dock">
    <header>
      <h2>第 {{ run.wins + 1 }} 战 <small>/ 60</small></h2>
      <strong>{{ road.forecast.title ?? road.offers[0].region }}</strong>
      <button @click="managing = !managing">{{ managing ? '返回行程' : '整备队伍' }}</button>
    </header>
    <template v-if="!managing">
      <p v-if="road.forecast.warning || road.forecast.hint">{{ road.forecast.warning ?? road.forecast.hint }}</p>
      <div class="exp-options paths">
        <button v-for="o in road.offers" :key="o.key" class="path-choice" @click="act(road.proceed(o.key))">
          <PetIcon :id="data.getSpecies(o.stop.roster[0])?.num" :species="data.getSpecies(o.stop.roster[0])" />
          <span
            >{{ o.region }} · {{ o.stop.location
            }}<b
              >{{ o.stop.invitation ? '邀战' : kinds[o.stop.kind] }}　{{
                o.stop.roster.map(world.name).join('、')
              }}　Lv.{{ o.stop.level }}</b
            >
            <small
              v-if="
                road.offers.length > 1 &&
                o.preview &&
                !o.stop.invitation &&
                road.offers.every(option => !option.stop.invitation)
              "
              >首领 · {{ world.name(o.preview.roster[0]) }}</small
            >
            <small v-if="o.clue"
              >第 {{ o.clue.battle }} 战 · {{ o.clue.location }}有{{ world.name(o.clue.species) }}的踪迹</small
            >
            <small v-else-if="o.stop.invitation">战胜后招募</small>
          </span>
          <strong>{{ o.stop.invitation ? '应战' : '迎战' }}</strong>
        </button>
      </div>
    </template>
    <template v-else>
      <div class="exp-options">
        <button v-for="(m, i) in run.team" :key="m.id" :aria-pressed="i === index" @click="selectMember(i)">
          {{ m.id === run.lead ? '首发 ' : '' }}{{ m.name }} Lv.{{ m.level
          }}<small>体力 {{ Math.ceil(m.hp * 100) }}%</small>
        </button>
      </div>
      <div class="exp-options">
        <button :disabled="!road.actions.canExecute(road.lead(member.id))" @click="act(road.lead(member.id))">
          设为首发
        </button>
        <button
          v-for="s in member.skills"
          :key="s"
          :disabled="!moves.length"
          :aria-pressed="picked === s"
          @click="picked = s"
        >
          {{ skillName(s) }}
          <small v-for="key in skillUpgrades(member, s)" :key="key"
            >{{ item(key).title }} · {{ item(key).detail }}</small
          >
        </button>
      </div>
      <div v-if="picked" class="exp-options">
        替换{{ skillName(picked) }}
        <button v-for="s in moves" :key="s" @click="replaceMove(s)">
          {{ skillName(s) }}
          <small v-for="key in skillUpgrades(member, s)" :key="key">{{ item(key).title }}</small>
        </button>
      </div>
      <p v-for="s in inactive" :key="s">
        未装备 · {{ skillName(s) }} ·
        {{
          skillUpgrades(member, s)
            .map(key => item(key).title)
            .join('、')
        }}
      </p>
      <p v-for="(count, key) in run.relics" :key="key">{{ rewardName(key) }} × {{ count }}</p>
    </template>
  </div>
</template>

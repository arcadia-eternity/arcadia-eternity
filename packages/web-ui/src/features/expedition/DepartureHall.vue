<script setup lang="ts">
import { computed, ref } from 'vue'
import { maxEquippedSkills } from '@arcadia-eternity/const'
import {
  starterOptions,
  initialFamilies,
  createDiscount,
  createHatchery,
  type ExpeditionContent,
  type Profile,
  type Starter,
} from '@arcadia-eternity/expedition'
import PetIcon from '@/components/PetIcon.vue'
import { useGameDataStore } from '@/stores/gameData'
import PartnerArt from './PartnerArt.vue'
import { gameplayName } from '@/i18n/environment'
import { skillName, stats } from './labels'
const props = defineProps<{ content: ExpeditionContent; profile: Profile; busy: boolean }>()
const emit = defineEmits<{ back: []; depart: [team: Starter[]]; profile: [p: Profile] }>()
const data = useGameDataStore()
const { content } = props
const budget = content.world!.spec.budget
const current = ref<string>(initialFamilies[0])
const roster = computed(() => Object.keys(props.profile.collection).map(k => starterOptions(content, props.profile, k)))
const selected = computed(() => roster.value.find(o => o.family === current.value)!)
const entry = computed(() => props.profile.collection[current.value])
const team = ref<string[]>([...initialFamilies])
const choices = ref<Record<string, Starter>>(Object.fromEntries(roster.value.map(o => [o.family, o.choice])))
const choice = computed(() => choices.value[current.value])
const cost = computed(() => roster.value.reduce((n, o) => n + (team.value.includes(o.family) ? o.cost : 0), 0))
const joined = computed(() => team.value.includes(current.value))
const reduction = createDiscount(content)
const { exchange } = createHatchery(content)
const family = computed(() => content.family(current.value))
const discount = computed(() => family.value.discounts[entry.value.discounts])
function toggle() {
  if (joined.value) team.value = team.value.filter(key => key !== current.value)
  else team.value.push(current.value)
}
function move(key: string) {
  const moves = choice.value.skills
  if (moves.includes(key)) choice.value.skills = moves.filter(s => s !== key)
  else if (moves.length < maxEquippedSkills) moves.push(key)
}
</script>
<template>
  <section class="exp-screen">
    <header>
      <button :disabled="busy" @click="emit('back')">返回</button>
      <h2>出发队伍</h2>
      <strong>费用 {{ cost }} / {{ budget }}</strong>
    </header>
    <div class="exp-formation">
      <div class="exp-roster">
        <button v-for="o in roster" :key="o.family" :aria-pressed="current === o.family" @click="current = o.family">
          <PetIcon :species="data.getSpecies(o.species)" :id="data.getSpecies(o.species)?.num" />
          {{ o.name }} <small>{{ o.cost }}</small>
        </button>
      </div>
      <PartnerArt :species="selected.species" />
      <div class="exp-info">
        <h2>{{ selected.name }}</h2>
        <select v-model="choice.nature" aria-label="性格">
          <option v-for="n in selected.natures" :key="n" :value="n">
            {{ gameplayName('nature', n, data.getNature(n)?.name) }}
          </option>
        </select>
        <dl class="exp-ivs" aria-label="个体值">
          <div v-for="(value, stat) in entry.best" :key="stat">
            <dt>{{ stats[stat] }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
        <div class="trait-grid">
          <button
            v-for="s in selected.moves"
            :key="s"
            :aria-pressed="choice.skills.includes(s)"
            :disabled="!choice.skills.includes(s) && choice.skills.length >= maxEquippedSkills"
            @click="move(s)"
          >
            {{ skillName(s) }}
          </button>
        </div>
        <button
          :disabled="!joined && (cost + selected.cost > budget || team.length >= 6 || !choice.skills.length)"
          @click="toggle"
        >
          {{ joined ? '移出队伍' : '加入队伍' }}
        </button>
        <div class="exp-candy">
          糖果 × {{ entry.candy }}
          <button
            v-if="discount"
            :disabled="busy || !reduction.canExecute(profile, [current])"
            @click="emit('profile', reduction.execute(profile, [current]))"
          >
            降费 −{{ discount.price }}
          </button>
          <button
            v-if="family.egg"
            :disabled="busy || !exchange.canExecute(profile, [current])"
            @click="emit('profile', exchange.execute(profile, [current]))"
          >
            兑蛋 −{{ family.egg.candy }}
          </button>
        </div>
      </div>
    </div>
    <footer>
      <button v-for="(id, i) in team" :key="id" @click="current = id">
        {{ i === 0 ? '首发 ' : '' }}{{ choices[id].name }}
      </button>
      <button
        class="go"
        :disabled="busy || !team.length || team.some(id => !choices[id].skills.length)"
        @click="
          emit(
            'depart',
            team.map(id => choices[id]),
          )
        "
      >
        出发
      </button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { nanoid } from 'nanoid'
import i18next from 'i18next'
import {
  ArrowPathIcon,
  BoltIcon,
  FireIcon,
  HeartIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  SunIcon,
  ChevronRightIcon,
  MinusCircleIcon,
} from '@heroicons/vue/24/solid'
import { useMediaImage } from '@/composition/useMediaImage'
import { mediaEnvironment } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import PetIcon from '@/components/PetIcon.vue'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import BattlePage from './battlePage.vue'
import MemberEditor from '@/features/expedition/MemberEditor.vue'
import TrainingDialog from '@/features/expedition/TrainingDialog.vue'
import { useExpedition } from '@/features/expedition/useExpedition'
import { enemyForm, enemyLevel, openingRage, opponentRage } from '@/features/expedition/roster'
import { form, baseLevel, recallable } from '@/features/expedition/growth'
import { resonancePath } from '@/features/expedition/boss'
import {
  cost,
  crossroads,
  encounter,
  hunt,
  length,
  origins,
  raidWindows,
  regions,
  routes,
  souls,
  type Region,
} from '@/features/expedition/world'
import {
  blessings,
  emblems,
  canDraft,
  chooseReward,
  contracts,
  finish,
  recruit,
  relics,
  rewards,
  soulRoutes,
  start,
  starterPool,
  useCamp,
  travel,
  type Reward,
  type Target,
} from '@/features/expedition/run'
import '@/features/expedition/expedition.css'

const { journal, run, catalog, name, launch, pause, active, resting, stage, busy, error, saveError, revision } =
  useExpedition()
const seed = ref(nanoid(10))
const origin = ref<Region>('grass')
const draft = ref<number[]>([6, 3, 9])
const departing = ref(false)
const spent = computed(() => draft.value.reduce((total, num) => total + cost(num), 0))
const chapter = computed(() =>
  Array.from({ length: 10 }, (_, index) => Math.floor((run.value?.step ?? 0) / 10) * 10 + index + 1),
)
const trace = computed(() => run.value && hunt(run.value))
const skillName = (id: string) => i18next.t(`${id}.name`, { ns: 'skill', nsSeparator: false, defaultValue: id })
const editing = ref<number>()
const training = ref<{ kind: 'lesson'; index: number; id: string } | { kind: Target['kind']; reward?: number }>()
const discoveries = computed(() => {
  const current = run.value
  const roster = catalog.value
  if (!current || !roster) return []
  return current.discoveries.flatMap(item => {
    const index = current.team.findIndex(pet => (item.family ? pet.family === item.family : pet.num === item.num))
    const pet = current.team[index]
    if (!pet || (item.skill && !pet.moves.includes(item.skill) && !pet.fresh.includes(item.skill))) return []
    return [{ ...item, index, pet, move: item.skill ? roster.skill(item.skill) : undefined }]
  })
})
const loot = computed(() => (run.value?.phase === 'reward' && catalog.value ? rewards(run.value, catalog.value) : []))
const camp = computed(() => {
  const current = run.value
  const roster = catalog.value
  if (!current || !roster || current.phase !== 'route' || current.visitedCamp === current.step) return
  const forge = current.team.some(pet => emblems(pet, roster).length)
  const recall = current.team.some(pet => recallable(pet).length)
  const seals = resonancePath(current)
  return forge || recall || seals.length ? { forge, recall, seals } : undefined
})
const rewardIcon = {
  memory: ArrowPathIcon,
  stones: ShieldCheckIcon,
  rally: BoltIcon,
  revive: SunIcon,
  supplies: HeartIcon,
  relic: StarIcon,
  blessing: FireIcon,
  guard: ShieldCheckIcon,
  pressure: MinusCircleIcon,
}
const replacement = ref<number>()
const confirmRetire = ref(false)
const auto = ref(true)
const intercept = ref(false)
const fight = computed(() => run.value && encounter(run.value))
const preview = computed(() => {
  const current = run.value
  if (!current || current.phase === 'ready') return current
  if (current.phase !== 'reward' || crossroads.includes(current.step)) return
  return { ...current, step: current.step + 1, raid: raidWindows.includes(current.step + 1) && intercept.value }
})
const nextFight = computed(() => {
  const current = preview.value
  if (!current || !catalog.value) return
  const next = encounter(current)
  const enemies = next.enemies.map((num, index) => enemyForm(current, num, index))
  const level = enemyLevel(current)
  return {
    ...next,
    enemies,
    level,
    species: catalog.value.get(enemies[0]).id,
    skills: catalog.value.loadout(enemies[0], next.elite, level),
  }
})
const titles = { won: '远征凯旋', lost: '全队失利', retired: '中途撤退' }
const finished = computed(() => run.value && Object.hasOwn(titles, run.value.phase))
const backdrop = useMediaImage(() =>
  catalog.value
    ? battleScene(mediaEnvironment(), 'background', fight.value?.background ?? 'bg:' + regions[origin.value].land)
    : undefined,
)
const hero = computed(() => ({
  backgroundImage: backdrop.url.value
    ? `linear-gradient(90deg,#061b29ed,#09273766),url("${backdrop.url.value}")`
    : undefined,
}))
const panorama = computed(() => (backdrop.url.value ? { '--exp-scene': `url("${backdrop.url.value}")` } : {}))
const scene = ref<HTMLElement>()
watch(
  [active, () => run.value?.phase],
  () => {
    if (!departing.value) scene.value?.scrollTo(0, 0)
  },
  { flush: 'post' },
)
function pick(num: number) {
  if (draft.value.includes(num)) draft.value = draft.value.filter(id => id !== num)
  else if (canDraft([...draft.value, num])) draft.value.push(num)
}
async function depart(prepare = false) {
  if (!catalog.value || !canDraft(draft.value) || busy.value) return
  journal.value.run = start(
    seed.value.trim() || nanoid(10),
    revision.value,
    origin.value,
    draft.value.map(catalog.value.member),
  )
  if (!prepare) {
    departing.value = true
    try {
      await launch()
    } finally {
      departing.value = false
    }
  }
}
function applyTraining(target: Target) {
  const action = training.value
  if (!run.value || !catalog.value || !action || action.kind === 'lesson') return
  if (action.reward !== undefined) accept(action.reward, target)
  else if (useCamp(run.value, catalog.value, target)) training.value = undefined
}
function accept(index: number, target?: Target) {
  const current = run.value
  if (!current || current.phase !== 'reward' || !catalog.value || busy.value) return
  const choice = loot.value[index]
  if (!target && (choice.kind === 'stones' || choice.kind === 'memory')) {
    training.value = { kind: choice.kind, reward: index }
    return
  }
  const direct = !!nextFight.value && auto.value
  if (!chooseReward(current, index, catalog.value, target)) return
  training.value = undefined
  if (raidWindows.includes(current.step)) current.raid = intercept.value
  intercept.value = false
  if (choice.kind === 'recruit' && current.pending.includes(choice.num)) {
    replacement.value = choice.num
    return
  }
  if (direct && !replacement.value) void launch()
}
function onward(destination: Region | number) {
  if (!run.value || !catalog.value || busy.value) return
  travel(run.value, destination, catalog.value)
  if (auto.value && !replacement.value) void launch()
}
function sign(num: number, index?: number) {
  if (!run.value || !catalog.value) return
  if (run.value.team.length === 6 && index === undefined) {
    replacement.value = num
    return
  }
  recruit(run.value, catalog.value, num, index)
  replacement.value = undefined
}
watch(
  () => run.value?.team.map(pet => pet.family),
  ids => {
    if (ids) journal.value.collection = [...new Set([...journal.value.collection, ...ids])]
  },
)
function rewardText(choice: Reward) {
  if (choice.kind === 'blessing') return blessings[choice.key]
  if (choice.kind === 'recruit')
    return [
      `招募${name(form(choice.num, baseLevel(run.value!.step + 1)))}`,
      run.value?.team.length === 6 ? '可替换队员' : '满体力入队',
    ]
  if (choice.kind === 'memory') return ['回忆蘑菇', '立即换回一招旧技能']
  if (choice.kind === 'relic') return relics[choice.key]
  if (choice.kind === 'stones') return ['纹章石', '立即为一只精灵装备专属纹章']
  if (choice.kind === 'revive') return ['复苏剂', '立即复活全部倒下队员至 60% 体力']
  if (choice.kind === 'rally') return ['鼓舞', '下一战开场怒气 +30']
  if (choice.kind === 'guard') return ['固守', '下一战全队体力上限 +15%']
  if (choice.kind === 'pressure') return ['压制', '下一战对手开场怒气 −15']
  return ['治疗剂', '存活队员立即恢复 50% 体力']
}
function retire() {
  if (busy.value) return
  finish(journal.value, 'retired')
  confirmRetire.value = false
}
function reset() {
  journal.value.run = undefined
  seed.value = nanoid(10)
  confirmRetire.value = false
  replacement.value = undefined
  intercept.value = false
  error.value = ''
}
</script>
<template>
  <div class="exp-root">
    <div v-if="active && run && stage" class="exp-battle" :inert="resting">
      <div class="exp-strip">
        <span>第 {{ stage.step + 1 }} 战 · {{ stage.location }} · {{ stage.title }}</span>
        <button :disabled="busy" @click="pause">暂离 · 保留开局</button>
      </div>
      <BattlePage :expedition="stage" :upcoming="resting ? nextFight : undefined" :inert="resting" @pause="pause" />
    </div>
    <div
      v-if="!active || resting"
      ref="scene"
      class="expedition"
      :class="{ 'exp-overlay': active || run?.phase === 'reward' || run?.phase === 'route' }"
      :style="panorama"
      :aria-busy="busy"
    >
      <div v-if="!(busy && active)" class="exp-wrap" :inert="busy">
        <div v-if="!active" class="line top">
          <router-link to="/local-battle">返回本地对战</router-link>
          <span v-if="run">种子 {{ run.seed }}</span>
          <span v-else>单人远征 · {{ length }} 战</span>
          <button v-if="run && !finished && !busy" @click="confirmRetire = !confirmRetire">结束挑战</button>
        </div>
        <div v-if="confirmRetire && run && !finished" class="row warning">
          撤退后无法继续本次挑战。
          <button @click="retire">确认撤退</button>
          <button @click="confirmRetire = false">取消</button>
        </div>
        <p v-if="saveError" class="warning" role="alert">存档写入失败或已在其他窗口变更。请勿关闭当前页面。</p>
        <p v-if="error" class="warning" role="alert">{{ error }}</p>
        <template v-if="catalog">
          <section v-if="!active && run?.phase !== 'reward' && run?.phase !== 'route'" class="landscape" :style="hero">
            <div>
              <div class="eyebrow">
                {{ run ? `阿卡迪亚远征　/　第 ${run.step + 1} 战` : `ARCADIA　/　01 — ${length}` }}
              </div>
              <h1 v-if="!run">阿卡迪亚远征</h1>
              <h1 v-else-if="run.phase === 'won' || run.phase === 'lost' || run.phase === 'retired'">
                {{ titles[run.phase] }}
              </h1>
              <h1 v-else>{{ fight?.location }}</h1>
              <p v-if="run">{{ run.path.map(id => regions[id].name).join(' · ') }}</p>
              <p v-else>四个氏族　·　南半球　·　能源之树</p>
            </div>
            <div class="boss">
              <PetIcon :id="1000" :species="catalog.get(1000)" />
              <div>
                <small>终局 · {{ length }}</small
                ><strong>{{ name(1000) }}</strong>
              </div>
            </div>
          </section>
          <div
            v-if="run && !active && !departing && run.phase !== 'reward' && run.phase !== 'route'"
            class="track"
            aria-label="远征进度"
          >
            <span
              v-for="num in chapter"
              :key="num"
              :class="{
                past: num <= run.step || run.phase === 'won',
                here: num === run.step + 1,
                big: num % 5 === 0 || num > 45,
              }"
              >{{ num }}</span
            >
          </div>
          <template v-if="!run || departing">
            <section>
              <div class="line">
                <h2>初始编队</h2>
                <span>Lv.10　{{ draft.length }} / 3 只　{{ spent }} / 10 费</span>
              </div>
              <div class="tiles">
                <button
                  v-for="num in starterPool(journal)"
                  :key="num"
                  class="pet"
                  :aria-pressed="draft.includes(num)"
                  :disabled="!draft.includes(num) && !canDraft([...draft, num])"
                  @click="pick(num)"
                >
                  <PetIcon :id="form(num, 10)" :species="catalog.get(form(num, 10))" />
                  <b>{{ name(form(num, 10)) }}</b>
                  <small>{{ cost(num) }} 费{{ form(num, 10) !== num ? ` · ${name(num)}` : '' }}</small>
                  <span v-if="draft.includes(num)" class="order">{{ draft.indexOf(num) === 0 ? '首发' : '后备' }}</span>
                  <ElementIcon :element="catalog.get(num).element" :size="18" />
                </button>
              </div>
            </section>
            <section>
              <h2>起点</h2>
              <div class="choices">
                <button v-for="id in origins" :key="id" :aria-pressed="origin === id" @click="origin = id">
                  <strong>{{ regions[id].name }}</strong>
                  <small>稀有踪迹 · {{ name(regions[id].beast) }}</small>
                </button>
              </div>
              <div class="line setup">
                <label>种子 <input v-model="seed" maxlength="64" aria-label="随机种子" /></label>
                <button @click="seed = nanoid(10)">换一个</button>
                <button :disabled="!canDraft(draft)" @click="depart(true)">先整备</button>
                <button class="primary" :disabled="!canDraft(draft)" @click="depart()">开始远征</button>
              </div>
            </section>
          </template>
          <template v-else-if="finished">
            <section class="line">
              <h2>{{ journal.records[0]?.wins }} 胜 · {{ run.turns }} 回合</h2>
              <span v-if="run.phase === 'won'">已解锁{{ name(1000) }}首发</span>
              <button class="primary" @click="reset">再度启程</button>
            </section>
          </template>
          <template v-else-if="fight">
            <header v-if="active || run.phase === 'reward' || run.phase === 'route'" class="line exp-result">
              <div>
                <div class="eyebrow">第 {{ run.step + 1 }} / {{ length }} 战　·　{{ fight.location }}</div>
                <h1 v-if="run.phase === 'reward'">
                  战斗胜利 <small>{{ run.lastTurns }} 回合</small>
                </h1>
                <h1 v-else-if="run.phase === 'route'">氏族试炼完成</h1>
                <h1 v-else>出战准备</h1>
              </div>
              <button v-if="active" @click="pause">暂离 · 保存进度</button>
            </header>
            <section v-if="discoveries.length" class="exp-growth" aria-live="polite">
              <div class="line">
                <h2 class="row"><SparklesIcon />{{ discoveries.some(item => item.move) ? '新招领悟' : '精灵进化' }}</h2>
                <small v-if="run.team.some(pet => pet.fresh.length)">开战前免费换招</small>
              </div>
              <div class="discoveries">
                <template v-for="item in discoveries" :key="`${item.pet.family}-${item.skill ?? 'evolution'}`">
                  <div v-if="item.from" class="evolved">
                    <PetIcon :id="item.num" :species="catalog.get(item.num)" />
                    <div>
                      <small>{{ name(item.from) }} 进化为</small><b>{{ name(item.num) }} Lv.{{ item.pet.level }}</b>
                    </div>
                  </div>
                  <button
                    v-else-if="item.move"
                    :class="{ fresh: item.pet.fresh.includes(item.move.id) }"
                    @click="training = { kind: 'lesson', index: item.index, id: item.move.id }"
                  >
                    <PetIcon :id="item.num" :species="catalog.get(item.num)" />
                    <div>
                      <small
                        >{{ name(item.num) }} Lv.{{ item.pet.level
                        }}{{ item.hidden ? ' · 隐藏技觉醒' : item.move.category === 'Climax' ? ' · 必杀' : '' }}</small
                      >
                      <b><ElementIcon :element="item.move.element" :size="19" />{{ skillName(item.move.id) }}</b>
                      <small>威力 {{ item.move.power }} · 怒气 {{ item.move.rage }}</small>
                    </div>
                    <span>{{ item.pet.moves.includes(item.move.id) ? '已装备' : '换招' }}<ChevronRightIcon /></span>
                  </button>
                </template>
              </div>
            </section>
            <section v-if="run.phase === 'reward' && !busy" class="exp-spoils">
              <div class="line">
                <h2>选择战利品</h2>
                <label v-if="nextFight"><input v-model="auto" type="checkbox" /> 领奖后直接开战</label>
              </div>
              <div class="choices">
                <button
                  v-for="(choice, index) in loot"
                  :key="index"
                  class="loot"
                  :data-kind="choice.kind"
                  @click="accept(index)"
                >
                  <PetIcon
                    v-if="choice.kind === 'recruit'"
                    :id="form(choice.num, baseLevel(run.step + 1))"
                    :species="catalog.get(form(choice.num, baseLevel(run.step + 1)))"
                  />
                  <component :is="rewardIcon[choice.kind]" v-else class="reward-icon" aria-hidden="true" />
                  <strong
                    >{{ choice.kind === 'relic' ? '遗物 · ' : choice.kind === 'blessing' ? '祝福 · ' : ''
                    }}{{ rewardText(choice)[0] }}</strong
                  >
                  <span>{{ rewardText(choice)[1] }}</span>
                </button>
              </div>
              <div v-if="nextFight" class="line next-fight">
                <span
                  >下一战 · {{ nextFight.location }}　Lv.{{ nextFight.level }}
                  {{ nextFight.enemies.map(name).join('、') }}</span
                >
                <label v-if="raidWindows.includes(run.step + 1)"
                  ><input v-model="intercept" type="checkbox" /> 拦截萨伦帝国 · 全队恢复 25%（含倒下）</label
                >
              </div>
            </section>
            <section v-else-if="run.phase === 'route' && !busy">
              <div v-if="camp" class="camp">
                <h2>营地 · 任选一次</h2>
                <div class="row">
                  <button v-if="camp.forge" @click="training = { kind: 'stones' }">装备纹章</button>
                  <button v-if="camp.recall" @click="training = { kind: 'memory' }">回忆旧招</button>
                  <button v-for="id in camp.seals" :key="id" @click="useCamp(run, catalog, id)">
                    封印{{ regions[id].name }}王魄
                  </button>
                </div>
              </div>
              <div class="line">
                <h2>{{ run.step === 39 ? '南半球航线' : '选择下一氏族' }}</h2>
                <label><input v-model="auto" type="checkbox" /> 抵达后直接开战</label>
              </div>
              <p>跨区恢复 50% 体力，复活 {{ run.relics.includes('nest') ? 2 : 1 }} 只</p>
              <div v-if="run.step === 39" class="choices">
                <button
                  v-for="(num, index) in souls"
                  :key="num"
                  :disabled="!soulRoutes(run).includes(num)"
                  @click="onward(num)"
                >
                  <PetIcon :id="num" :species="catalog.get(num)" /><strong>{{ name(num) }}</strong>
                  <span>{{ ['风刃氏族', '虫群氏族 · 击退一次帝国突袭', '超能氏族 · 两次速胜或持有星图'][index] }}</span>
                </button>
              </div>
              <div v-else class="choices">
                <button v-for="id in routes(run, run.relics.includes('compass'))" :key="id" @click="onward(id)">
                  <PetIcon :id="regions[id].beast" :species="catalog.get(regions[id].beast)" />
                  <strong>{{ regions[id].name }}</strong>
                  <small v-if="id === 'fly' && run.path.at(-1) === 'fire'">灰烬岔口 → 飞翼之核</small>
                  <span>{{ regions[id].wild.map(pair => name(pair[1])).join('、') }}</span>
                  <small>稀有踪迹 · {{ name(regions[id].beast) }}</small>
                </button>
              </div>
            </section>
            <section v-else-if="!busy && nextFight">
              <div class="line">
                <h2>{{ fight.title }}</h2>
                <span
                  >我方怒气 {{ openingRage(run, catalog) }} · 对手 {{ opponentRage(run)
                  }}{{ run.tactic === 'guard' ? ' · 全队体力上限 +15%' : '' }}</span
                >
              </div>
              <div class="line">
                <div class="row">
                  <div v-for="num in nextFight.enemies" :key="num" class="enemy">
                    <PetIcon :id="num" :species="catalog.get(num)" />{{ name(num) }} Lv.{{ nextFight.level }}
                  </div>
                </div>
                <button class="primary" @click="launch">进入第 {{ run.step + 1 }} 战</button>
              </div>
              <label v-if="raidWindows.includes(run.step)" class="row detour">
                <input v-model="run.raid" type="checkbox" />拦截萨伦帝国 · 全队恢复 25%（含倒下）
              </label>
            </section>
            <section v-if="preview?.step === 46">
              <div class="row">
                <strong>牵制一名护卫</strong>
                <button
                  v-for="id in [90, 234] as const"
                  :key="id"
                  :disabled="!run.unlocked.includes(id)"
                  :aria-pressed="run.diversion === id"
                  @click="run.diversion = run.diversion === id ? undefined : id"
                >
                  {{ name(id) }} · {{ id === 90 ? '20 次速胜' : '5 次击退帝国' }}
                </button>
              </div>
            </section>
            <section v-if="run.pending.length">
              <h2>可签约</h2>
              <div class="row">
                <button v-for="num in run.pending" :key="num" class="row" @click="sign(num)">
                  <PetIcon :id="num" :species="catalog.get(num)" />招募{{ name(num) }}
                </button>
              </div>
              <div v-if="replacement" class="row detour">
                替换后原队员将离队
                <button v-for="(pet, index) in run.team" :key="pet.family" @click="sign(replacement, index)">
                  替换{{ name(pet.num) }}
                </button>
                <button @click="replacement = undefined">取消</button>
              </div>
            </section>
          </template>
          <section v-if="run && !busy">
            <div class="line">
              <h2>远征队</h2>
              <span>{{ run.team.filter(pet => pet.hp).length }} / {{ run.team.length }} 可参战</span>
            </div>
            <div class="tiles">
              <button
                v-for="(pet, index) in run.team"
                :key="pet.family"
                :disabled="finished"
                class="pet"
                @click="editing = index"
              >
                <span v-if="pet === run.team.find(item => item.hp > 0)" class="order">首发</span>
                <PetIcon :id="pet.num" :species="catalog.get(pet.num)" />
                <b>{{ name(pet.num) }} Lv.{{ pet.level }}{{ pet.emblem ? ' ◆' : '' }}</b>
                <meter min="0" max="1" :value="pet.hp" :aria-label="name(pet.num) + '体力'" />
                <small
                  >{{ pet.hp ? Math.ceil(pet.hp * 100) + '%' : '倒下' }} ·
                  <strong v-if="pet.fresh.length">学习 {{ pet.fresh.length }}</strong
                  ><template v-else>整备</template></small
                >
              </button>
            </div>
            <p v-if="!finished && trace?.clue && run.step < trace.step">
              <strong>{{ name(trace.num) }}踪迹 · 第 {{ trace.step + 1 }} 战</strong>　{{ trace.task }}　{{
                run.pursuit
              }}
              / {{ trace.goal }}
            </p>
            <div v-if="!finished && (run.phase === 'route' || preview?.step === 49)" class="row detour">
              <strong>约瑟 · 王魄共鸣</strong>
              <span>{{
                resonancePath(run)
                  .map(id => regions[id].name)
                  .join('、') || '已全部封印'
              }}</span>
            </div>
            <details v-if="run.relics.length || run.blessing">
              <summary>遗物 · {{ run.relics.length }}</summary>
              <p v-if="run.blessing">
                <strong>{{ blessings[run.blessing][0] }}</strong>　{{ blessings[run.blessing][1] }}
              </p>
              <p v-for="id in run.relics" :key="id">
                <strong>{{ relics[id][0] }}</strong>　{{ relics[id][1] }}
              </p>
            </details>
            <MemberEditor
              v-if="editing !== undefined"
              :run="run"
              :catalog="catalog"
              :index="editing"
              :name="name(run.team[editing].num)"
              @close="editing = undefined"
            />
            <TrainingDialog
              v-if="training"
              :action="training"
              :name="name"
              :run="run"
              :catalog="catalog"
              @close="training = undefined"
              @apply="applyTraining"
            />
          </section>
          <details v-if="run && !finished">
            <summary>签约条件 · 已达成 {{ run.unlocked.length }} / 4</summary>
            <p v-for="goal in contracts(run, catalog)" :key="goal.num" class="line">
              <strong>{{ name(goal.num) }}</strong>{{ goal.label
              }}<span>{{ run.unlocked.includes(goal.num) ? '已解锁' : `${goal.progress} / ${goal.goal}` }}</span>
            </p>
            <p>通过氏族或南半球试炼后，对应灵兽或魂兽可直接签约。</p>
            <p>击退一次帝国突袭或持有星图，可从火幻氏族直达尚未探索的飞翼氏族。</p>
          </details>
          <details>
            <summary>终局情报 · 第 50 战　{{ name(1000) }}</summary>
            <p>约瑟有五段体力，55 怒气。破段后溢出伤害保留 35%。擎天修罗可清除强化，震世逆空波无视防御强化和护盾。</p>
            <p>第三段起，约瑟会使用途经氏族的王魄技能。招募对应灵兽或在跨区营地封印一族。</p>
            <p>第 47 战可牵制已解锁的雷伊或凯萨。第 46 战后全队恢复 50%，第 49 战后全队回满，均包含倒下的队员。</p>
            <p>撒旦的必杀可使其暴走，纹章会在变身时回复 30% 体力。优先控制怒气。</p>
            <p>每战后存活成员恢复 15% 体力，战内治疗最多保留到本场初始体力。怒气、印记与能力等级重置。</p>
            <p>新招募的精灵可在下次出发时选择。通关后解锁约瑟。</p>
          </details>
          <details>
            <summary>挑战记录 · {{ journal.records.length }}　收藏 · {{ journal.collection.length }}</summary>
            <p v-for="record in journal.records" :key="record.date" class="line">
              <strong>{{ titles[record.result] }} · {{ record.wins }} 胜</strong>
              <span>{{ record.turns }} 回合　{{ record.team.map(name).join('、') }}</span>
              <button :disabled="!!run" @click="seed = record.seed">{{ record.seed }}</button>
            </p>
            <p v-if="journal.collection.length">{{ journal.collection.map(name).join('、') }}</p>
          </details>
          <p v-if="run && revision !== run.revision" class="warning">
            本机环境已更新，本次挑战的技能效果可能发生变化。
          </p>
        </template>
      </div>
    </div>
  </div>
</template>

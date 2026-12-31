<script setup lang="ts">
import DrawTicket from '@/features/expedition/DrawTicket.vue'
import EggCradle from '@/features/expedition/EggCradle.vue'
import RoutePreview from '@/features/expedition/RoutePreview.vue'
import { journeyBackdrop } from '@/features/expedition/roadScene'
import StageBanner from '@/features/expedition/StageBanner.vue'
import RewardCard from '@/features/expedition/RewardCard.vue'
import GemSocket from '@/features/expedition/GemSocket.vue'
import InventorySlot from '@/features/expedition/InventorySlot.vue'
import { rewardIcon } from '@/features/expedition/itemArt'
import { rarities } from '@/features/expedition/labels'
import StoragePetCard from '@/components/team/StoragePetCard.vue'
import StorageEmptySlot from '@/components/team/StorageEmptySlot.vue'
import { getDefaultTeam } from '@/services/defaultTeam'
import TrainingBudget from '@/components/team/TrainingBudget.vue'
import TrainingStats from '@/components/team/TrainingStats.vue'
import { buildStatSteps } from '@/utils/teamBuildComparison'
import TeamSkillSlot from '@/components/team/TeamSkillSlot.vue'
import SeerButton from '@/components/SeerButton.vue'
import { computed, nextTick, ref } from 'vue'
import RageWater from '@/components/battle/RageWater.vue'
import PetEdgeGlow from '@/components/battle/PetEdgeGlow.vue'
import { seerSelect } from '@/components/seerSelect'
import '@/assets/battle/theme.css'
import SkillButton from '@/components/battle/SkillButton.vue'
import BattleSkillCard from '@/components/battle/BattleSkillCard.vue'
import ExpeditionSkillView from '@/features/expedition/ExpeditionSkillView.vue'
import ArchiveCase from '@/features/expedition/ArchiveCase.vue'
import BattleLogEntry from '@/components/battle/BattleLogEntry.vue'
import RerollButton from '@/features/expedition/RerollButton.vue'
import {
  effectiveElements,
  BattleMessageType as Message,
  AttackTargetOpinion,
  Gender,
  type SkillMessage,
} from '@arcadia-eternity/const'
import SpeciesPreview from '@/components/dex/SpeciesPreview.vue'
import GenderIcon from '@/components/GenderIcon.vue'
import SeerDialog from '@/components/SeerDialog.vue'
import SeerDigits from '@/components/SeerDigits.vue'
import SeerRange from '@/components/SeerRange.vue'
import SeerSelect from '@/components/SeerSelect.vue'
import PartyPosition from '@/features/expedition/PartyPosition.vue'

import ContentDescription from '@/components/ContentDescription'
import SeerTooltip from '@/components/SeerTooltip.vue'
import { useGameDataStore } from './stores/gameData'
import SeerRichText from '@/components/SeerRichText'
import SeerMarkReference from '@/components/SeerMarkReference.vue'

const storedPet = getDefaultTeam().pets[0]
const storageAction = ref('双击移动 · 右键或长按打开菜单')
const stacks = ref(25)
const data = useGameDataStore()
function battleSkill(id: string): SkillMessage {
  const skill = data.getSkill(id)
  return {
    ...skill,
    isUnknown: false,
    id: id as SkillMessage['id'],
    baseId: id as SkillMessage['baseId'],
    tag: skill.tags ?? [],
    priority: skill.priority ?? 0,
    multihit: skill.multihit ?? 1,
    target: skill.target ?? AttackTargetOpinion.opponent,
    element: skill.element as SkillMessage['element'],
  }
}
const marks = data.marks
const selectedMark = ref('mark_ruodianjihao')

const pages = {
  buttons: '按钮控件',
  windows: '窗口底纹',
  battle: '战斗组件',
  rich: '富文本',
  type: '徽章字色',
  controls: '设置扭蛋',
  bag: '精灵背包',
  voyage: '远征补给',
}
const page = ref<keyof typeof pages>('buttons')
// Only the gallery imports the SFC source. Keep examples and their snippets together.
const props = defineProps<{ source: string }>()
const search = ref('')
const catalog = ref<HTMLElement>()
const componentSources = [...props.source.matchAll(/^import (\w+) from '@\/((?:components|features)\/[^']+)'/gm)].map(
  ([, name, path]) => ({ name, path: 'src/' + path + (path.endsWith('.vue') ? '' : '.ts') }),
)
const examples = [
  ...props.source.matchAll(/^ +<figure\b[^>]*>([\s\S]*?)<figcaption>.*?>([^<]*)<\/button><\/figcaption>/gm),
].map(([full, body, label], index) => {
  const code = body
    .replace(/^\s*\n/, '')
    .trimEnd()
    .replace(/^        /gm, '')
  const tags = new Set([...body.matchAll(/<([A-Z]\w*)\b/g)].map(match => match[1]))
  const paths = componentSources.filter(item => tags.has(item.name)).map(item => item.path)
  const kind = label.startsWith('样式示例')
    ? '样式示例'
    : paths.length
      ? '真实组件'
      : [...tags].some(tag => tag.startsWith('El'))
        ? '表单控件'
        : '样式示例'
  return { label, code, index, paths, terms: [kind, full, ...paths].join(' ').toLowerCase() }
})
const matches = computed(() => {
  const words = search.value.trim().toLowerCase().split(/\s+/)
  return examples.filter(item => words.every(word => item.terms.includes(word)))
})
const current = ref<(typeof examples)[number]>()
const canCopy = !!navigator.clipboard
const copied = ref(false)
function cards() {
  return Array.from(catalog.value!.querySelectorAll('section > figure'))
}
async function locate(index: number) {
  const card = cards()[index]
  page.value = card.parentElement!.className as keyof typeof pages
  search.value = ''
  await nextTick()
  card.scrollIntoView({ block: 'center' })
  card.querySelector<HTMLButtonElement>('.sample-code')!.focus({ preventScroll: true })
}
function inspect(event: MouseEvent) {
  const card = (event.currentTarget as HTMLElement).closest('figure')!
  copied.value = false
  current.value = examples[cards().indexOf(card)]
}
async function copyExample() {
  await navigator.clipboard.writeText(current.value!.code)
  copied.value = true
}
const narrow = ref(false)
const fullTeam = ref(false)
const saving = ref(false)
const query = ref('迪兰特')
const frozen = ref(false)
const level = ref(100)
const health = ref(85)
const rage = ref(45)
const acting = ref(false)
const deployed = ref(true)
const turn = ref(1)
const form = ref(0)
const lineup = ['休罗斯', '迪兰特', '拉奥叶', '拂晓兔', '沙皇鸟', '寒冰龟']
const leader = ref(lineup[0])
const showTasks = ref(false)
const draft = ref('')
function confirmLeader() {
  leader.value = draft.value
  draft.value = ''
}
const position = ref(0)
const fee = ref(0)
const model = ref('动态模型')
const volume = ref(50)
const turnSeconds = ref(30)
const trainingPet = ref(getDefaultTeam().pets[0])
const trainingStats = computed(() => buildStatSteps(trainingPet.value, data))
const initialTrainingStats = trainingStats.value
const move = ref<string | undefined>('skill_ruodianbiaoji')
const climax = ref<string | undefined>('skill_dixiulazhinu')
const skillChoices = computed(() => {
  const normal: { id: string }[] = []
  const climax: { id: string }[] = []
  for (const skill of Object.values(data.skills.byId)) {
    const choices = skill.category === 'Climax' ? climax : normal
    choices.push({ id: skill.id })
  }
  return { normal, climax }
})
const previewGender = ref(Gender.Male)
const normalOpen = ref(false)
const climaxOpen = ref(false)
const navigation = ref(0)
const specimen = computed(() => data.getSpecies('pet_xiuluosi'))
const logRows = [
  { type: Message.TurnStart, content: '第 1 回合' },
  { type: Message.SkillUse, content: '迪兰使用水泡' },
  { type: Message.Damage, content: '休咻 −27 HP' },
  { type: Message.SkillUse, content: '休咻使用火焰' },
  { type: Message.Damage, content: '迪兰 −6 HP' },
  { type: Message.TurnStart, content: '第 2 回合' },
]
const mode = ref(0)
const slot = ref(1)
const avatar = ref(0)
const selectedSkill = ref<number>()
const category = ref(0)
const samples = [
  ['common', 'potion', '体力药剂'],
  ['rare', 'potion.large', '高级体力药剂'],
  ['epic', 'potion.rage', '怒气药剂'],
  ['legendary', 'training.level', '升级果'],
  ['mythic', 'aim.starlight', '招式宝石'],
] as const
const rarity = ref<keyof typeof rarities>()
</script>

<template>
  <main ref="catalog" class="seer-window seer-window--metal" :class="{ 'is-narrow': narrow }">
    <div class="seer-hex seer-hex--frame" aria-hidden="true"></div>
    <h1 class="seer-title"><span class="seer-art seer-art--silver">约瑟传说</span> 界面样式库</h1>
    <div class="preview-tools">
      <span
        >交互预览 <b>{{ pages[page] }}</b></span
      >
      <input
        v-model="search"
        class="seer-input catalog-search"
        type="search"
        aria-label="查找元件"
        placeholder="查找元件、源码路径或“样式示例”"
        @keydown.esc="search = ''"
        @keydown.enter.prevent="search.trim() && matches.length && locate(matches[0].index)"
      />
      <label class="seer-field">
        窄屏预览
        <input v-model="narrow" class="seer-switch" type="checkbox" />
      </label>
    </div>
    <div v-if="search.trim()" class="catalog-matches seer-scroll">
      <span role="status">{{ matches.length }} 个匹配</span>
      <button v-for="item in matches" :key="item.index" @click="locate(item.index)">{{ item.label }}</button>
    </div>
    <SeerDialog v-if="current" title="调用示例" style="--seer-dialog-width: 680px" @close="current = undefined">
      <strong>{{ current.label }}</strong>
      <code v-for="path in current.paths" :key="path" class="block text-xs break-all">{{ path }}</code>
      <pre class="catalog-source seer-scroll"><code>{{ current.code }}</code></pre>
      <p>模板片段来自 SeerUiPreview.vue，变量和事件请接入自己的数据。</p>
      <template #footer>
        <SeerButton variant="reflect" @click="current = undefined">关闭</SeerButton>
        <SeerButton v-if="canCopy" variant="reflect" tone="gold" @click="copyExample">{{
          copied ? '已复制' : '复制模板'
        }}</SeerButton>
      </template>
    </SeerDialog>
    <nav aria-label="元件分类">
      <label v-for="(label, key) in pages" :key="key" class="seer-tab">
        <input :id="key" v-model="page" type="radio" name="page" :value="key" />{{ label }}
      </label>
    </nav>
    <section class="buttons">
      <h2><span class="seer-ticks"></span>主操作</h2>
      <figure>
        <div class="state-example">
          <div class="sample-row">
            <SeerButton type="primary" :disabled="fullTeam" @click="fullTeam = true">加入队伍</SeerButton>
            <SeerButton type="danger" plain :disabled="!fullTeam" @click="fullTeam = false">移出队伍</SeerButton>
          </div>
          <output aria-live="polite">{{ fullTeam ? '6 / 6 · 队伍已满' : '5 / 6 · 可加入' }}</output>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">满队禁用｜SeerButton · primary / danger</button>
        </figcaption>
      </figure>
      <figure>
        <div class="state-example">
          <div class="sample-row">
            <SeerButton type="primary" :loading="saving" @click="saving = true">保存</SeerButton>
            <SeerButton :disabled="!saving" @click="saving = false">取消</SeerButton>
          </div>
          <label class="seer-field">加载中<input v-model="saving" type="checkbox" class="seer-switch" /></label>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">加载、恢复｜SeerButton · loading</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton variant="reflect">取消</SeerButton>
          <SeerButton variant="reflect" tone="gold">开始匹配</SeerButton>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">同组悬停对照｜SeerButton · reflect / gold</button>
        </figcaption>
      </figure>
      <figure>
        <div><SeerButton variant="amber">确 定</SeerButton></div>
        <figcaption><button class="sample-code" @click="inspect($event)">SeerButton · amber</button></figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton type="success" plain>通过</SeerButton>
          <SeerButton type="warning" plain>警告</SeerButton>
          <SeerButton type="danger" link>移除</SeerButton>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">状态色和行内操作｜SeerButton · plain / link</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton variant="glass">战斗</SeerButton><SeerButton variant="glass" aria-pressed="true">换宠</SeerButton
          ><SeerButton variant="glass" disabled>空过</SeerButton>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">SeerButton · glass</button></figcaption>
      </figure>
      <figure>
        <div><button class="seer-glass-surface" style="padding: 6px 18px">返回营地</button></div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            .seer-glass-surface · 仅材质，字号和间距由控件决定
          </button>
        </figcaption>
      </figure>
      <figure>
        <div><SeerButton variant="outline">本地战报</SeerButton><SeerButton variant="clear">导出</SeerButton></div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">SeerButton · outline / clear</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <button class="seer-btn seer-btn--round">＋</button
          ><button class="seer-btn seer-btn--round" disabled>－</button
          ><button class="seer-btn seer-btn--close" aria-label="关闭按钮示例"></button>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-btn--round / .seer-btn--close</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton variant="outline" tone="gold" size="small">小型</SeerButton>
          <SeerButton variant="outline" tone="gold">标准</SeerButton>
          <SeerButton variant="outline" tone="gold" size="large">大型</SeerButton>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">金色描边 · small / default / large</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>全局导航</h2>
      <figure>
        <div>
          <nav class="seer-navigation seer-controls" aria-label="导航样式预览">
            <div class="seer-nav-main">
              <button
                v-for="(label, i) in ['队伍', '远征', '图鉴']"
                :key="label"
                type="button"
                class="seer-nav-link"
                :aria-current="navigation === i ? 'page' : undefined"
                @click="navigation = i"
              >
                {{ label }}
              </button>
            </div>
          </nav>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">样式示例 · 全局导航 / 当前页｜src/App.vue</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>选择和检索</h2>
      <figure>
        <div>
          <label class="seer-tab"><input type="radio" name="kind" checked />全部</label
          ><label class="seer-tab seer-tab--gold"><input type="radio" name="kind" />收藏</label>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-tab / .seer-tab--gold</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <label class="seer-tab seer-tab--check"><input type="checkbox" checked />技能</label
          ><label class="seer-tab seer-tab--check"><input type="checkbox" />体力</label>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-tab--check</button></figcaption>
      </figure>
      <figure>
        <div>
          <label class="seer-search" style="width: 90%"
            ><input type="search" class="seer-input" aria-label="搜索精灵" placeholder="搜索精灵名或 ID"
          /></label>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-search / .seer-input</button>
        </figcaption>
      </figure>
    </section>
    <section class="windows">
      <h2><span class="seer-ticks"></span>经典框体</h2>
      <figure>
        <div><div class="sample seer-window">钢制窗框</div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-window</button></figcaption>
      </figure>
      <figure>
        <div><div class="sample seer-window seer-window--metal">金属光带</div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-window--metal</button></figcaption>
      </figure>
      <figure>
        <div><div class="sample seer-tile">斜面玻璃</div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-tile</button></figcaption>
      </figure>
      <figure>
        <div><div class="sample seer-inset">内嵌阅读区</div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-inset</button></figcaption>
      </figure>
      <figure>
        <div>
          <div class="sample seer-tooltip seer-tooltip--compact">
            <strong style="color: var(--seer-cyan)">追击</strong><br />使弱点记号换场继承
          </div>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-tooltip</button></figcaption>
      </figure>
      <figure>
        <div><div class="sample seer-scan">扫描底纹</div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-scan</button></figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>科技装饰</h2>
      <figure>
        <div>
          <div style="width: 90%">
            <div class="seer-title">精灵背包</div>
            <hr class="seer-divider" />
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-title / .seer-divider</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <div class="seer-beam" style="width: 100%">携带的精灵</div>
          <div class="seer-trapezoid">能力分配</div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-beam / .seer-trapezoid</button>
        </figcaption>
      </figure>
      <figure>
        <div><span class="seer-ticks"></span><span class="seer-pill">首发</span><span class="seer-ticks"></span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-pill / .seer-ticks</button></figcaption>
      </figure>
      <figure>
        <div><div class="seer-hex pattern" style="width: 90%"></div></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-hex</button></figcaption>
      </figure>
      <figure>
        <div><div class="seer-matrix pattern" style="width: 90%"></div></div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">面板下沿点缀｜.seer-matrix</button>
        </figcaption>
      </figure>
      <figure class="preview-frame">
        <div>
          <div
            class="seer-arena"
            style="width: min(720px, 98%); container-type: inline-size; aspect-ratio: 2; margin: 16px 0"
          >
            <div class="seer-arena__tabs">
              <button
                v-for="(label, i) in ['普通模式', '50V50模式']"
                :key="label"
                class="seer-tab"
                :aria-pressed="mode === i"
                @click="mode = i"
              >
                {{ label }}
              </button>
            </div>
            <span class="seer-arena__page">1 / 1</span>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            .seer-arena · 可选 .seer-arena__tabs / .seer-arena__page
          </button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <div class="seer-command-deck" style="width: 100%">
            <SeerButton variant="clear">观战</SeerButton>
            <button class="seer-btn seer-btn--hero">开始对战</button>
          </div>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-command-deck</button></figcaption>
      </figure>
      <figure>
        <div>
          <div class="seer-radar"></div>
          <div class="seer-radar seer-radar--segments"></div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            细线定位环、分段展示环｜.seer-radar / .seer-radar--segments
          </button>
        </figcaption>
      </figure>
    </section>
    <section class="battle">
      <h2><span class="seer-ticks"></span>战斗动效</h2>
      <figure class="water-example">
        <div class="state-example">
          <div class="effect-surface">
            <RageWater :active="page === 'battle'" :charge="rage / 100" :class="{ subdued: acting && rage === 100 }" />
            <strong>必杀</strong>
            <span>{{ rage < 100 ? '怒气不足' : acting ? '暂不可用' : '可以释放' }}</span>
            <output>{{ rage }} / 100</output>
          </div>
          <SeerRange v-model="rage" aria-label="必杀怒气" />
          <div class="sample-row">
            <button v-for="n in [0, 45, 100]" :key="n" class="seer-tab" :aria-pressed="rage === n" @click="rage = n">
              {{ n }}
            </button>
            <label class="seer-tab seer-tab--check"><input v-model="acting" type="checkbox" />行动中</label>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            调节水位，满怒时切换行动状态｜RageWater / SeerRange
          </button>
        </figcaption>
      </figure>
      <figure>
        <div class="state-example">
          <button class="effect-surface" :aria-pressed="deployed" @click="deployed = !deployed">
            <PetEdgeGlow :active="page === 'battle' && deployed" />
            <span class="seer-pet-icon" aria-hidden="true"></span>
            <strong>迪兰特</strong>
            <span>{{ deployed ? '出战' : '待命' }}</span>
          </button>
          <label class="seer-field">出战流光<input v-model="deployed" class="seer-switch" type="checkbox" /></label>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">圆角边缘流光｜PetEdgeGlow</button></figcaption>
      </figure>
      <figure>
        <div class="state-example">
          <output>体力 {{ health }} / 100</output>
          <div class="meter-samples" :style="{ '--value': health + '%' }">
            <span class="seer-meter"></span>
            <span class="seer-meter seer-meter--orange"></span>
            <span class="seer-meter seer-meter--geo"></span>
          </div>
          <SeerRange v-model="health" aria-label="体力展示值" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">同值对照｜.seer-meter / --orange / --geo</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>战斗信息</h2>
      <figure>
        <div>
          <div class="battle-theme" style="width: min(250px, 100%)">
            <SkillButton :skill="battleSkill('skill_zhongzibaodan')" :type-effectiveness="2" />
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">种子爆弹 · 悬停或点击详情｜SkillButton</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <BattleSkillCard :skill="battleSkill('skill_ruodianbiaoji')" style="width: min(250px, 100%)" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">战斗详情 · 普通｜BattleSkillCard · .seer-cut</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <BattleSkillCard :skill="battleSkill('skill_wujindaxuanwo')" style="width: 100%" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            战斗详情 · 必杀｜BattleSkillCard · .seer-cut seer-cut--gold
          </button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <span class="seer-slot">展示</span>
          <button
            v-for="n in 3"
            :key="n"
            class="seer-slot"
            :aria-pressed="slot === n"
            :disabled="n === 3"
            @click="slot = n"
          >
            0{{ n }}
          </button>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-slot / button.seer-slot</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>对战操作</h2>
      <figure>
        <div><button class="seer-btn seer-btn--hero">对战奖励</button></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-btn--hero</button></figcaption>
      </figure>
      <figure>
        <div>
          <button class="seer-pager" aria-label="上一页" :disabled="turn === 1" @click="turn--">‹</button>
          <span class="seer-pill">{{ turn }} / 9</span>
          <button class="seer-pager" aria-label="下一页" :disabled="turn === 9" @click="turn++">›</button>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-pager / .seer-pill</button></figcaption>
      </figure>
      <figure>
        <div><span class="seer-art seer-art--gold">开始对战</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art .seer-art--gold</button></figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>竞技场</h2>
      <figure>
        <div>
          <button
            v-for="(name, i) in ['拉奥', '拉奥苗', '拉奥叶']"
            :key="name"
            class="seer-geo"
            :class="{ 'seer-geo--gold': form === i }"
            :aria-pressed="form === i"
            @click="form = i"
          >
            {{ name }}
          </button>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">递进选择、当前阶段｜.seer-geo / .seer-geo--gold</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <button class="seer-geo seer-geo--diamond">切换</button
          ><button class="seer-geo seer-geo--gold seer-geo--diamond">挑战</button>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-geo--diamond</button></figcaption>
      </figure>
    </section>
    <section class="rich">
      <h2><span class="seer-ticks"></span>印记和提示框</h2>
      <figure>
        <div>
          <SeerMarkReference id="mark_ruodianjihao" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">弱点记号｜SeerMarkReference</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <ElSelectV2
            v-bind="seerSelect"
            v-model="selectedMark"
            filterable
            aria-label="选择印记 ID"
            :options="marks.allIds.map(id => ({ value: id, label: id }))"
          />
          <SeerMarkReference :id="selectedMark" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">按 ID 切换印记｜SeerMarkReference</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerTooltip portal preview-on-tap>
            <template #trigger><SeerButton variant="clear">查看规则</SeerButton></template>
            <SeerRichText text="使<mark>mark_ruodianjihao</mark>换场继承" nested />
          </SeerTooltip>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">自定义提示｜SeerTooltip / SeerRichText</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>印记引用 · 悬停或点按查看说明</h2>
      <figure>
        <div>
          <ContentDescription namespace="skill" content-id="skill_ruodianbiaoji" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">技能 · 弱点标记｜ContentDescription</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <ContentDescription namespace="mark" content-id="mark_ability_zhongjie" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">特性 · 终结｜ContentDescription</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <ContentDescription namespace="mark" content-id="mark_emblem_zhuiji" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">纹章 · 追击｜ContentDescription</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>数值和语义色</h2>
      <figure>
        <div>
          <ContentDescription namespace="mark" content-id="mark_yishang" :context="{ stack: stacks }" />
          <SeerRange v-model="stacks" :min="1" :max="100" aria-label="易伤层数" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">易伤 · 调整层数｜ContentDescription</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerRichText text="<heal>恢复30点体力</heal>，获得<shield>50点护盾</shield>和<rage>10点怒气</rage>" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">回复 · 护盾 · 怒气｜SeerRichText</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerRichText
            text="<guaranteedHit>必中</guaranteedHit>，<buff>强化自身物攻1级</buff>，<debuff>弱化对手物防1级</debuff>，使对手<status>烧伤</status>"
          />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">命中 · 强化 · 弱化 · 异常｜SeerRichText</button>
        </figcaption>
      </figure>
    </section>

    <section class="type">
      <h2><span class="seer-ticks"></span>艺术字</h2>
      <figure>
        <div><span class="seer-art seer-art--silver">永恒</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art--silver</button></figcaption>
      </figure>
      <figure>
        <div><span class="seer-art">战报回放</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art</button></figcaption>
      </figure>
      <figure>
        <div><span class="seer-art seer-art--gold">自组对战</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art--gold</button></figcaption>
      </figure>
      <figure>
        <div><span class="seer-art seer-art--orange">随机对战</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art--orange</button></figcaption>
      </figure>
      <figure>
        <div><span class="seer-art seer-art--green">开始回放</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-art--green</button></figcaption>
      </figure>
      <figure>
        <div>
          <span class="seer-badge seer-badge--gold">胜</span><span class="seer-badge seer-badge--red">负</span
          ><span class="seer-badge">平</span>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-badge / --gold / --red</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>字体和配色</h2>
      <figure>
        <div><span style="font: 21px var(--seer-title)">约瑟传说</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">--seer-title</button></figcaption>
      </figure>
      <figure>
        <div><span style="font: 21px var(--seer-number)">VICTORY 99</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">--seer-number</button></figcaption>
      </figure>
      <figure>
        <div><span style="font: 16px var(--seer-body)">精灵的能力提升了！</span></div>
        <figcaption><button class="sample-code" @click="inspect($event)">--seer-body</button></figcaption>
      </figure>
      <div class="palette">
        <span style="--swatch: var(--seer-ink)">--seer-ink</span
        ><span style="--swatch: var(--seer-rule)">--seer-rule</span
        ><span style="--swatch: var(--seer-sub)">--seer-sub</span
        ><span style="--swatch: var(--seer-text)">--seer-text</span
        ><span style="--swatch: var(--seer-cyan)">--seer-cyan</span
        ><span style="--swatch: var(--seer-rim)">--seer-rim</span
        ><span style="--swatch: var(--seer-gold)">--seer-gold</span
        ><span style="--swatch: var(--seer-red)">--seer-red</span
        ><span style="--swatch: var(--seer-green)">--seer-green</span>
      </div>
    </section>
    <section class="controls">
      <h2><span class="seer-ticks"></span>表单状态</h2>
      <figure>
        <div class="state-example">
          <ElInput
            v-model="query"
            class="seer-textbox"
            clearable
            :disabled="frozen"
            aria-label="精灵搜索示例"
            placeholder="输入精灵名"
          />
          <div class="sample-row">
            <button class="seer-tab" @click="query = '精灵名称超长时检查输入框和右侧清除按钮是否挤压'">长文本</button>
            <button class="seer-tab" @click="query = ''">留空</button>
            <label class="seer-tab seer-tab--check"><input v-model="frozen" type="checkbox" />禁用</label>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">聚焦、清除、溢出｜ElInput · .seer-textbox</button>
        </figcaption>
      </figure>
      <figure>
        <div class="state-example">
          <label class="seer-field">
            等级
            <ElInputNumber
              v-model="level"
              class="seer-stepper"
              controls-position="right"
              :min="1"
              :max="100"
              :value-on-clear="1"
              aria-label="等级"
            />
          </label>
          <label class="seer-field">
            纯数值
            <ElInputNumber
              v-model="level"
              class="seer-stepper"
              size="small"
              :controls="false"
              :min="1"
              :max="100"
              :value-on-clear="1"
              aria-label="纯数值"
            />
          </label>
          <div class="sample-row">
            <button class="seer-tab" @click="level = 1">最低 1</button>
            <button class="seer-tab" @click="level = 100">最高 100</button>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            同值联动、边界禁用｜ElInputNumber · .seer-stepper
          </button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>游戏设置</h2>
      <figure>
        <div class="seer-controls">
          <ElInputNumber
            v-model="turnSeconds"
            class="seer-stepper"
            aria-label="每回合时间限制"
            :precision="0"
            :min="1"
            :max="86400"
            :value-on-clear="30"
          />
          秒
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">ElInputNumber · .seer-stepper</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <label class="seer-field">音乐<input class="seer-switch" type="checkbox" checked /></label>
          <label class="seer-field">音效<input class="seer-switch" type="checkbox" /></label>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-switch</button></figcaption>
      </figure>
      <figure>
        <div>
          <label class="seer-field"
            >精灵表现<SeerSelect v-model="model">
              <option>动态模型</option>
              <option>纯图片战斗</option>
            </SeerSelect></label
          >
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">SeerSelect · .seer-select</button></figcaption>
      </figure>
      <figure>
        <div>
          <label class="demo-level"
            >音量 <output>{{ volume }}%</output>
            <SeerRange v-model="volume" />
          </label>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">SeerRange · .seer-range</button></figcaption>
      </figure>
      <figure>
        <div>
          <label class="demo-level">
            音量 <output>{{ volume }}%</output>
            <ElSlider v-model="volume" class="seer-slider" aria-label="音量" />
          </label>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">带数值提示的滑块 · ElSlider / .seer-slider</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>远征</h2>
      <figure>
        <div>
          <DrawTicket ticket="regular" :remaining="3" :free="10" />
          <DrawTicket ticket="premium" :remaining="0" :free="10" disabled />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">DrawTicket · 抽取次数和余券</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <EggCradle />
          <EggCradle gold />
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">EggCradle · 普通 / 传说</button></figcaption>
      </figure>
      <figure>
        <div>
          <progress aria-label="普通精元蛋" class="seer-progress" value="78" max="100"></progress
          ><progress
            aria-label="传说精元蛋"
            class="seer-progress"
            style="color: var(--seer-gold)"
            value="44"
            max="100"
          ></progress>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-progress</button></figcaption>
      </figure>
      <figure class="preview-frame">
        <div>
          <div class="seer-window seer-window--metal">
            <span class="seer-hex seer-hex--frame" aria-hidden="true"></span>
            <div class="seer-console">
              <strong class="seer-title">孵化舱</strong
              ><button class="seer-btn seer-btn--close" aria-label="关闭样例"></button>
            </div>
            <div class="seer-field">精元蛋 <span class="seer-pill">12 / 99</span></div>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-console / .seer-hex--frame</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton id="open-sample" variant="reflect" @click="draft = leader">打开弹窗</SeerButton>
          <output>首发：{{ leader }}</output>
          <SeerDialog v-if="draft" title="队伍整备" @close="draft = ''">
            <label class="seer-field">
              首发精灵
              <SeerSelect v-model="draft" class="seer-picker">
                <option v-for="name in lineup" :key="name">{{ name }}</option>
              </SeerSelect>
            </label>
            <label class="seer-field">
              队伍顺序
              <SeerSelect :model-value="0" disabled><option :value="0">第 1 位</option></SeerSelect>
            </label>
            <template #footer>
              <SeerButton variant="reflect" @click="draft = ''">取消</SeerButton>
              <SeerButton variant="reflect" tone="gold" @click="confirmLeader">确定</SeerButton>
            </template>
          </SeerDialog>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            SeerDialog / SeerSelect · 普通选择、禁用、键盘 Esc 关闭
          </button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerButton @click="showTasks = true">查看长列表</SeerButton>
          <SeerDialog v-if="showTasks" title="资源更新列表" style="--dialog-width: 560px" @close="showTasks = false">
            <p v-for="i in 32" :key="i">精灵资源包 {{ i }} · 等待更新</p>
            <template #footer><SeerButton type="primary" @click="showTasks = false">关闭</SeerButton></template>
          </SeerDialog>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">SeerDialog · 长列表独立滚动，标题和操作区固定</button>
        </figcaption>
      </figure>
    </section>
    <section class="bag">
      <h2><span class="seer-ticks"></span>精灵图鉴</h2>
      <figure>
        <div>
          <ArchiveCase
            v-if="page === 'bag'"
            :species="specimen.id"
            :number="specimen.num"
            name="休罗斯"
            :elements="effectiveElements(specimen, data.rules?.mechanics?.dualElements)"
            :entry="{ captured: 3, hatched: 1, candy: 5 }"
          />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">ArchiveCase · 档案陈列框 / 收集统计</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <button class="seer-avatar" aria-label="精灵" :aria-pressed="avatar === 0" @click="avatar = 0">
            <span class="seer-avatar-frame"><span class="seer-pet-icon"></span></span>
          </button>
          <button class="seer-avatar" aria-label="未知精灵" :aria-pressed="avatar === 1" @click="avatar = 1">
            <span class="seer-avatar-frame"><span class="seer-unknown-pet"></span></span>
          </button>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            .seer-avatar / .seer-avatar-frame / .seer-pet-icon / .seer-unknown-pet
          </button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <button
            class="seer-skill"
            :aria-expanded="normalOpen"
            aria-controls="normal-tip"
            @click="normalOpen = !normalOpen"
          >
            <ExpeditionSkillView :skill="data.getSkill('skill_shuipao')" compact :level="1" />
          </button>
          <div id="normal-tip" class="seer-tooltip" :hidden="!normalOpen">
            <ContentDescription namespace="skill" content-id="skill_shuipao" />
          </div>
          <button
            class="seer-skill"
            :aria-expanded="climaxOpen"
            aria-controls="climax-tip"
            @click="climaxOpen = !climaxOpen"
          >
            <ExpeditionSkillView :skill="data.getSkill('skill_wujindaxuanwo')" compact />
          </button>
          <div id="climax-tip" class="seer-tooltip" :hidden="!climaxOpen">
            <ContentDescription namespace="skill" content-id="skill_wujindaxuanwo" />
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">远征技能简卡｜ExpeditionSkillView · compact</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>精灵培养</h2>
      <figure>
        <div>
          <div class="w-full space-y-3">
            <TrainingBudget :evs="trainingPet.evs" />
            <TrainingStats
              :pet="trainingPet"
              v-model:evs="trainingPet.evs"
              v-model:ivs="trainingPet.ivs"
              v-model:iv-max="trainingPet.ivMax"
              :initial-stats="initialTrainingStats"
              :computed-stats="trainingStats"
            />
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            能力值配置 · 学习力｜TrainingStats / TrainingBudget
          </button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <TeamSkillSlot
            id="loadout-demo"
            style="width: 100%"
            :entry="{ id: move ?? '', position: 0, category: 'normal', index: 0 }"
            :choices="skillChoices.normal"
            @change="move = $event"
          />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">普通技能槽 · TeamSkillSlot</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <TeamSkillSlot
            id="climax-demo"
            style="width: 100%"
            :entry="{ id: climax ?? '', position: 0, category: 'climax', index: 0 }"
            :choices="skillChoices.climax"
            @change="climax = $event"
          />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">必杀技能槽 · TeamSkillSlot</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SpeciesPreview v-if="page === 'bag'" :species="data.getSpecies('pet_xiuluosi')" style="width: 100%" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            精灵展示｜SpeciesPreview · 皮肤 / 战斗模型 / 立绘 / 动作
          </button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>精灵仓库</h2>
      <figure>
        <div>
          <div
            class="seer-storage-rack"
            style="width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px"
          >
            <StoragePetCard
              :pet="storedPet"
              species-label="always"
              @menu="storageAction = '更多操作 · ' + storedPet.name"
              @move="storageAction = '移动 · ' + storedPet.name"
            />
            <StorageEmptySlot />
            <small class="col-span-2" aria-live="polite">{{ storageAction }}</small>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">精灵仓库｜StoragePetCard / StorageEmptySlot</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>对战匹配</h2>
      <figure>
        <div>
          <div class="seer-match-wait">
            <span class="seer-match-pulse" aria-hidden="true"></span>
            <p role="status">正在寻找对手</p>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            样式示例 · 匹配等待 / 状态脉冲｜src/components/MatchmakingPanel.vue
          </button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>队伍整备</h2>
      <figure>
        <div>
          <PartyPosition :position="position" :size="lineup.length" @move="position = $event" />
          <div class="seer-scroll seer-scan sample-roster" tabindex="0" role="region" aria-label="精灵名单">
            <div v-for="(name, index) in lineup" :key="name" :aria-current="index === position">
              {{ name }}
            </div>
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">PartyPosition · .seer-picker / .seer-scroll</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <div class="battle-theme seer-scroll-compact" tabindex="0" role="log" aria-label="战斗记录">
            <BattleLogEntry v-for="(row, i) in logRows" :key="i" :message="row" />
          </div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">BattleLogEntry · 战斗记录 / .seer-scroll-compact</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <SeerSelect v-model="fee" aria-label="费用筛选示例">
            <option :value="0">全部费用</option>
            <option v-for="cost in 12" :key="cost" :value="cost">{{ cost }} 费</option>
          </SeerSelect>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-select::picker(select)</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <GenderIcon :gender="Gender.Male" />
          <GenderIcon :gender="Gender.Female" />
          <GenderIcon :gender="Gender.NoGender" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">GenderIcon · .seer-gender-icon</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <ElSelectV2
            v-bind="seerSelect"
            v-model="previewGender"
            :options="[{ value: Gender.Male, label: '雄性' }]"
            aria-label="性别示例"
          >
            <template #default="{ item }">
              <div style="display: flex; align-items: center; gap: 4px">
                <GenderIcon :gender="item.value" />{{ item.label }}
              </div>
            </template>
          </ElSelectV2>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">单行性别 · ElSelectV2 / .seer-menu</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <GemSocket aria-label="空槽" />
          <GemSocket :icon="rewardIcon('aim.starlight')" aria-label="已镶嵌" />
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">GemSocket · 空槽 / 已镶嵌</button></figcaption>
      </figure>
      <figure>
        <div class="selection">
          <button class="seer-bag-skill" :aria-pressed="selectedSkill === 0" @click="selectedSkill = 0">
            <ExpeditionSkillView :skill="data.getSkill('skill_ruodianbiaoji')" />
          </button>
          <button class="seer-bag-skill critical" :aria-pressed="selectedSkill === 1" @click="selectedSkill = 1">
            <ExpeditionSkillView :skill="data.getSkill('skill_dixiulazhinu')" />
          </button>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">
            远征技能详情｜ExpeditionSkillView · .seer-bag-skill
          </button>
        </figcaption>
      </figure>
    </section>
    <section class="voyage">
      <h2><span class="seer-ticks"></span>远征背景和资料</h2>
      <figure class="preview-frame">
        <div
          class="seer-sky"
          style="padding: 32px 0; display: grid; justify-items: center; grid-template-columns: minmax(0, 1fr)"
        >
          <dl class="seer-fields" style="width: min(60%, 280px)">
            <div>
              <dt>姓名</dt>
              <dd>休罗斯</dd>
            </div>
            <div>
              <dt>等级</dt>
              <dd>100</dd>
            </div>
            <div>
              <dt>体力</dt>
              <dd>100%</dd>
            </div>
            <div>
              <dt>纹章</dt>
              <dd>炎火</dd>
            </div>
          </dl>
          <div class="seer-notice" style="width: 96%">每场胜利推进所有精元蛋的孵化进度</div>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-sky / .seer-notice / .seer-fields</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>道具收藏柜</h2>
      <figure>
        <div class="demo-side">
          <button
            v-for="(label, i) in ['遗物', '招式宝石', '精灵宝石']"
            :key="label"
            class="seer-tab seer-side-tab"
            :aria-pressed="category === i"
            @click="category = i"
          >
            {{ label }}
          </button>
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">.seer-tab.seer-side-tab</button></figcaption>
      </figure>
      <figure>
        <div>
          <InventorySlot
            v-for="[tone, id, name] in samples"
            :key="tone"
            :card="{ first: { id, rarity: tone }, name, rarity: rarities[tone], isUnlocked: true }"
            :selected="rarity === tone"
            @select="rarity = tone"
          />
          <InventorySlot :card="{ first: { id: '' }, name: '', rarity: '', isUnlocked: false }" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">InventorySlot · 稀有度 / 未解锁</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <span class="seer-bean" role="img" aria-label="赛尔豆"></span>
          <span class="seer-currency">100</span>
          <span class="seer-currency seer-counter"><SeerDigits tone="gold" value="400" /> 赛尔豆</span>
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">.seer-bean / .seer-currency / SeerDigits</button>
        </figcaption>
      </figure>
      <h2><span class="seer-ticks"></span>战后补给</h2>
      <figure>
        <div>
          <RewardCard
            :reward="{ from: 'free', rarity: 'rare', name: '高级体力药剂', art: rewardIcon('potion.large') }"
          />
          <RewardCard
            :reward="{
              from: 'shop',
              rarity: 'legendary',
              name: '招式宝石',
              art: rewardIcon('aim.starlight'),
              price: 200,
              disabled: true,
            }"
          />
        </div>
        <figcaption><button class="sample-code" @click="inspect($event)">RewardCard · 免费 / 禁用</button></figcaption>
      </figure>
      <figure>
        <div>
          <RerollButton :price="150" />
          <RerollButton :price="0" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">RerollButton · 免费 / 付费重抽</button>
        </figcaption>
      </figure>
      <figure>
        <div>
          <StageBanner :battle="2" />
          <RoutePreview :scene="journeyBackdrop('fire', '焰之森')" region="火幻氏族" location="焰之森" />
        </div>
        <figcaption>
          <button class="sample-code" @click="inspect($event)">StageBanner / RoutePreview · 远征场景</button>
        </figcaption>
      </figure>
    </section>
    <footer>
      <span>悬停查看高光，点击示例下方的名称查看并复制模板。</span><code>src/assets/seer-ui/index.css</code>
    </footer>
  </main>
</template>

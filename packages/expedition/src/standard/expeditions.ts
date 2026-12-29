import { kaiserDuel, formation, twins, competitive } from './challengePolicies'
import { observeThunderRescue, thunderBattle } from './thunderDuel'
import { fatigue, rally, tailwind } from '../modifiers/definitions'
import { kaiyi } from '@arcadia-eternity/expedition-assets/battle/standard/kaiyi'
import { findPair } from '../run/pairs'
import { discoverExpeditionItems } from '../profile/itemDiscoveries'
import { knows, note, page, scout } from './series'
import { reserve, reservedStop } from '../world/contracts'
import { chapterFor } from '../world/schedule'
import { encounterFor } from '../world/roster'
import { join } from './growthEvents'
import { GameRng } from '@arcadia-eternity/battle/engine'
import type { EventContext, EventOption, RoadEvent, Stage } from '../world/events'
import { moveMember, openingMember, type Journey } from '../run/state'

const keep = (c: Journey) => c
export const pass = { key: 'pass', label: '沿原路前进', apply: keep }

// Keep the opening fight and leave at least one route battle before the sequel.
export function storySlots({ openSlots, rng }: EventContext) {
  const later = openSlots.filter(at => at >= openSlots[0] + 2)
  if (!later.length) return openSlots.slice(0, 1)
  const timing = new GameRng(rng.getState().seed + '/follow-up')
  return [openSlots[0], later[timing.nextInt(0, later.length - 1)]]
}

export function accept(key: string, label: string, ...stages: Stage[]): EventOption {
  const [first] = stages
  // Later dialogue belongs to its own invitation.
  const detail = first.optional ? '第 ' + (first.at + 1) + ' 战前可谢绝' : first.detail
  return {
    key,
    label,
    detail: detail === label ? undefined : detail,
    apply: keep,
    contract: { stages },
  }
}

// Every branch owns its opposing team. Rescued guests and challengers are
// deliberately separate, including when their species happen to match.
const grass: RoadEvent = {
  id: 'grass-defense',
  timing: 'adventure',
  milestone: run => !!knows(run, 'uniform') && run.path?.at(-1) === 'grass',
  replacesWild: true,
  recruits: [
    { species: 'pet_fengyong', source: '信奉广场 · 草系保卫战' },
    { species: 'pet_qingfeng', source: '碧玉森林 · 追击巴卢特' },
  ],
  offer(ctx) {
    const { camp, region } = ctx
    const openSlots = storySlots(ctx)
    if (camp || region !== 'grass' || !openSlots.length) return
    const stages: Stage[] = [
      {
        at: openSlots[0],
        title: '帝国卫兵',
        location: '信奉广场',
        roster: ['pet_zhongjiadujiao'],
        recruit: 'pet_fengyong',
        detail: '击败重甲独角，救出蜂蛹',
      },
    ]
    if (openSlots.length > 1)
      stages.push({
        at: openSlots[1],
        title: '巴卢特',
        location: '碧玉森林',
        optional: true,
        roster: ['pet_qingfeng'],
        recruit: 'pet_qingfeng',
        detail: '蜂蛹认出了车头的铃声。巴卢特还没走远。',
      })
    const uniform: EventOption[] = []
    if (knows(ctx.current.run, 'uniform')) {
      const release = join(ctx, 'pet_fengyong', '信奉广场 · 囚车', 'free', '穿上制服，改写名册')
      uniform.push({
        ...release,
        detail: '消耗制服',
        apply(c) {
          const next = release.apply(c)
          return { ...next, run: { ...next.run, storyFlags: next.run.storyFlags?.filter(f => f !== 'uniform') } }
        },
      })
    }
    return {
      title: '草系保卫战',
      text: '卫兵递来名册。「三只蜂蛹，签个字。」多罗在车底敲了三下。车里回了四下。巴蒂低声说：「第四下在车头。押车的那只也被锁住了。」',
      options: [
        accept('rescue', '拦车救援', ...stages),
        ...uniform,
        {
          key: 'pass',
          label: '跟车找到岗哨',
          detail: '侦察本区',
          apply: (c: Journey) => note(scout(c, ctx.chapter), 'convoy'),
        },
      ],
    }
  },
}

const water: RoadEvent = {
  id: 'water-source',
  timing: 'adventure',
  recruits: [
    { species: 'pet_xiaoba', source: '水源之心 · 萨伦士官' },
    { species: 'pet_azi', source: '水源之心 · 缇娜' },
  ],
  offer({ camp, region, openSlots, current, content, world }) {
    if (camp || region !== 'water' || !openSlots.length) return
    const stop = { at: openSlots[0], location: '水源之心' }
    return {
      title: '重夺水源之心',
      text:
        '缇娜把战书钉在闸上，约你到河口决斗。巴蒂：「墨还没干，纸背怎么就湿透了？」上游传来第二声开闸的钟响。' +
        (knows(current.run, 'convoy') ? '你认出了押运记号。两路岗哨的位置一清二楚。' : ''),
      options: [
        accept('mouth', '夺回河口', {
          ...stop,
          title: '帝国士官',
          roster: ['pet_batu'],
          recruit: 'pet_xiaoba',
          detail: '迎战巴图',
        }),
        accept('upstream', '突袭上游', {
          ...stop,
          title: '缇娜',
          roster: ['pet_zidian'],
          recruit: 'pet_azi',
          detail: '迎战紫电',
        }),
        pass,
      ].map((o: EventOption) => {
        const run = current.run
        if (!knows(run, 'convoy') || !o.contract || openSlots[0] !== run.wins) return o
        const contract = reserve(run, 'water-source', o.key, o.contract)
        const stop = reservedStop(world, { ...run, contract })!
        const enemy = encounterFor(content, run, stop).enemies[0]
        return { ...o, detail: o.detail + ' · 已探明首个招式', skill: enemy.skills[0] }
      }),
    }
  },
}

function rayDuel(at: number): Stage {
  return {
    at,
    title: '雷伊',
    location: '时镜之岛',
    roster: ['pet_leiyi'],
    recruit: 'pet_leiyi',
    detail: '与雷伊切磋',
  }
}
function rescueDuel(at: number): Stage {
  return { ...rayDuel(at), optional: true, acceptDetail: '落败也能继续远征' }
}
const thunder: RoadEvent = {
  battle(encounter, stage) {
    if (!stage.optional) return
    return {
      ...thunderBattle(encounter, 1),
      continueOnDefeat: true,
      recovery: 'victory-or-continued-defeat',
      defeatNotice: '雷伊为全队恢复了全部体力',
      start: run => observeThunderRescue(run, encounter.enemies[0].id),
    }
  },
  id: 'thunder-rescue',
  timing: 'legend',
  group: 'challenge',
  rare: true,
  recruits: [
    { species: 'pet_dayandujiao', source: '召唤雷伊 · 解救独角' },
    { species: 'pet_leiyi', source: '召唤雷伊 · 切磋' },
  ],
  offer(ctx) {
    const { camp, region } = ctx
    const openSlots = storySlots(ctx)
    if (camp || !['fly', 'bug'].includes(region) || !openSlots.length) return
    const stages: Stage[] = [
      {
        at: openSlots[0],
        title: '帝国卫兵',
        location: region === 'bug' ? '虫穴地牢' : '时镜之岛',
        roster: ['pet_zhongjiadujiao', 'pet_batu'],
        recruit: 'pet_dayandujiao',
        detail: '撑过 3 回合或取胜',
        objective: { kind: 'retreat', turns: 3 },
      },
    ]
    if (openSlots.length > 1) stages.push(rescueDuel(openSlots[1]))
    const escape = accept('escape', '掩护大眼独角撤离', ...stages)
    const options = [escape]
    const next = ctx.openSlots[1]
    if (next === openSlots[0] + 1) {
      const rush = accept(
        'break',
        '打碎召唤器，追上雷伊',
        {
          ...stages[0],
          objective: undefined,
          detail: '击败两名卫兵',
        },
        { ...rescueDuel(next), detail: '雷伊在前方等你。' },
      )
      options.push(
        page(
          'wire',
          '顺着独角咬住的电线看去',
          '巴蒂：「电线另一头接着召唤器！把它砸了，雷伊就自由了。可卫兵都守在那儿……」',
          [rush, escape, pass],
        ),
      )
    }
    return {
      title: '召唤雷伊',
      text: '萨伦士兵按下开关，雷伊的闪电却劈开了牢门。大眼独角钻出铁栏，死死咬住一根电线，怎么拽也不肯走。',
      options: [...options, pass],
    }
  },
}

const sparring = { continueOnDefeat: true, defeatNotice: '切磋落败，队伍体力已恢复至战前状态' }
const sparringDetail = '落败保留战前体力，继续远征'

const ray: RoadEvent = {
  battle: encounter => ({
    ...thunderBattle(encounter, 3),
    ...sparring,
    // Protected losses preserve pending effects, but the head start belongs to this duel alone.
    start: run => ({
      observe() {},
      settle: (_, current) => (run.contract?.choice === 'rush' ? fatigue.remove(tailwind.remove(current)) : current),
    }),
  }),
  id: 'ray',
  timing: 'legend',
  group: 'challenge',
  rare: true,
  recruits: [{ species: 'pet_leiyi', source: '落雷 · 雷伊切磋' }],
  offer({ chapter, camp, openSlots, current: { run } }) {
    if (chapter === 0 || camp || !openSlots.length) return
    const duel = accept('duel', '等雷声落下再出手', { ...rayDuel(openSlots[0]), detail: sparringDetail })
    const options = [duel]
    if (!tailwind.get(run) && !fatigue.get(run) && openSlots[0] === run.wins)
      options.push({
        ...duel,
        key: 'rush',
        label: '趁闪电亮起抢跑',
        detail: '本战首发速度 +1 级 · 初怒 −15 · ' + sparringDetail,
        apply: c => fatigue.grant(tailwind.grant(c)),
      })
    return {
      title: '天边的落雷',
      text: '雷伊在沙地上划了一条线。「听见雷声就开打。你要是看见闪电就冲过来……」他退了半步，笑了。「也算。」',
      options: [...options, pass],
    }
  },
}

const kaiser: RoadEvent = {
  id: 'kaiser',
  battle: () => ({ ...kaiserDuel, ...sparring }),
  timing: 'legend',
  group: 'challenge',
  rare: true,
  recruits: [{ species: 'pet_kaisa', source: '蛮神战场 · 凯萨的战书' }],
  offer({ chapter, camp, openSlots, current: { run } }) {
    if (chapter === 0 || camp || !openSlots.length) return
    const duel = accept('duel', '自行安排首发', {
      at: openSlots[0],
      title: '凯萨',
      location: '蛮神战场',
      roster: ['pet_kaisa'],
      recruit: 'pet_kaisa',
      detail: sparringDetail,
    })
    const options = [duel]
    const target = run.team.find(m => m.hp > 0 && m.id !== openingMember(run)?.id)
    if (target)
      options.push({
        ...duel,
        key: 'lead-' + target.id,
        label: '让' + target.name + '首发',
        apply: c => ({ ...c, run: moveMember(c.run, target.id) }),
      })
    return {
      title: '凯萨的战书',
      speaker: 'pet_kaisa',
      text: target
        ? '「站在后面的' + target.name + '，刚才一直盯着我的拳头。好眼力！敢不敢第一个上？」'
        : '「接得住我这一拳，就带我一起走！」战书的边缘还在燃烧。',
      options: [...options, pass],
    }
  },
  reward(c) {
    if (!c.run.previousLead || c.run.contract?.choice !== 'lead-' + c.run.previousLead) return c
    const { profile } = c
    return { ...c, profile: { ...profile, tickets: { ...profile.tickets, regular: profile.tickets.regular + 1 } } }
  },
}

function met({ current: { run }, content }: EventContext, species: string) {
  const family = content.forSpecies(species)?.id
  return (
    !!family &&
    (run.starters.includes(family) || run.recruited?.includes(family) || run.team.some(m => m.species === species))
  )
}

export const phantom = 'expedition-phantom:pet_yinglingdehuanshi'
export const invasion: RoadEvent = {
  id: 'invasion',
  timing: 'legend',
  group: 'challenge',
  invitationLabel: '追踪影灵兽',
  contracts: true,
  rare: true,
  once: 'invasion',
  offer(ctx) {
    const { camp, content, rng } = ctx
    const openSlots = storySlots(ctx)
    if (ctx.chapter < 2 || camp || openSlots.length < 2 || !content.forSpecies(phantom)) return
    const target = met(ctx, 'pet_kaisa')
      ? ['暗影替身', 'pet_xiaoemo']
      : rng.nextInt(0, 1)
        ? ['黑化凯萨', 'pet_kaisa']
        : ['受侵蚀的艾丽希斯', 'pet_ailixisi']
    const rescue: Stage = {
      at: openSlots[0],
      title: target[0],
      location: '微光湖畔',
      roster: [target[1]],
      detail: '迎战' + target[0],
    }
    const chase: Stage = {
      at: openSlots[1],
      title: '影灵的幻视',
      location: '能源之潮',
      roster: [phantom],
      moves: ['anyingbianta', 'jingxianghongmo', 'anyingzhuizong', 'gouhunlueduo'].map(
        k => 'expedition-phantom:skill_' + k,
      ),
      recruit: phantom,
      optional: true,
      // PetConfig dictionary 2561 identifies the apparition as the guide.
      detail: '树根下伸出一只手。「叫我引路者就好。」你低头一看，自己的影子已经牵住了它。',
      acceptDetail: '影灵兽受击时会生成影钩',
    }
    const pursue = accept('rescue', '循影救援', rescue, chase)
    const sever = accept('sever', '斩断影线，只救湖畔', rescue)
    return {
      title: '影灵兽入侵',
      speaker: target[1],
      text: '「别让倒钩碰到湖水！」守护者的影子裂成两半，一半在岸上挣扎，另一半正沿着树根滑向水面。',
      options: [
        pursue,
        page(
          'hooks',
          '查看树根上的倒钩',
          '倒钩把两道影子串在一起。斩断它，岸上的守护者就能挣脱束缚，可你也会失去追踪影灵兽的线索。',
          [
            {
              ...sever,
              detail:
                rescue.detail + ' · ' + (rally.get(ctx.current.run) ? '保留初怒加成' : '本战初怒 +30') + ' · 放弃追踪',
              apply: c => rally.grant(c),
            },
            pursue,
          ],
        ),
        pass,
      ],
    }
  },
  reward(c, step) {
    if (step !== 0) return c
    const { profile } = c
    return { ...c, profile: { ...profile, tickets: { ...profile.tickets, regular: profile.tickets.regular + 1 } } }
  },
}

// Existing saves can be inside the hooks dialogue or have either battle booked.
// New journeys find the apparition exclusively through the shadow trial.
export const savedInvasion: RoadEvent = {
  ...invasion,
  offer: ctx => (ctx.current.run.eventPage?.id === invasion.id ? invasion.offer(ctx) : undefined),
}

const gates = [
  { name: '试炼之门', roster: ['pet_luni'], recruits: ['pet_tangni'] },
  { name: '勇士之门', roster: ['pet_changbihou'], recruits: ['pet_daerhou'] },
  { name: '竞技之门', roster: ['pet_daimuchilunying', 'pet_luni', 'pet_changbihou'], recruits: ['pet_chilunying'] },
  { name: '英雄之门', roster: ['pet_daguan'], recruits: ['pet_xiaojie'] },
  { name: '双子之门', roster: ['pet_kaluote', 'pet_kateluo'], recruits: ['pet_kaluo', 'pet_kate'] },
] as const
const ingvar: RoadEvent = {
  id: 'ingvar',
  battle: (_, stage) => (stage.twinGate ? twins : stage.roster.length > 1 ? competitive : undefined),
  timing: 'challenge',
  group: 'challenge',
  once: 'ingvar',
  rare: true,
  recruits: gates.flatMap(g => g.recruits.map(species => ({ species, source: '英格瓦要塞 · ' + g.name }))),
  offer(ctx) {
    const { current, camp, world, rng, openSlots } = ctx
    if (camp || !openSlots.length) return
    const healthy = current.run.team.filter(m => m.hp > 0)
    const choices = gates.filter(
      g => healthy.length >= g.roster.length && (g.name !== '双子之门' || openSlots[0] === current.run.wins),
    )
    const [selected, ...others] = rng.shuffle(choices)
    type Gate = (typeof gates)[number]
    const difficult = (gate: Gate) => gate.roster.length > 1
    const second = others.find(g => difficult(g) !== difficult(selected)) ?? others[0]
    function enter(key: string, gate: Gate): EventOption {
      const stage: Stage = {
        at: openSlots[0],
        title: gate.name,
        location: gate.name,
        roster: [...gate.roster],
        recruit: gate.recruits[0],
        detail: gate.roster.map(world.name).join('、'),
      }
      if (gate.name !== '双子之门') return accept(key, gate.name, stage)
      const fight: EventOption = {
        key: 'fight',
        label: '双打出战',
        detail: '无替补',
        lineup: { limit: 2, starters: 2 },
        bookLineup: ([first, second]) => ({
          stages: [
            {
              ...stage,
              form: 'fixed',
              twinGate: { pair: [first, second], secondRecruit: gate.recruits[1] },
            },
          ],
        }),
        apply: keep,
      }
      return {
        key: 'twins',
        label: gate.name,
        detail: '双打 · 限两只',
        apply: keep,
        next: {
          title: gate.name,
          cast: gate.roster,
          text: '卡罗特和卡特罗各按住一扇门。「挑两只精灵，跟我们打一场！」',
          options: [fight, { key: 'back', label: '重选门印', returnToRoot: true, apply: keep }],
        },
      }
    }
    return {
      title: '英格瓦要塞',
      text: '六番队长把两枚门印推到桌边。「挑一枚。你进门，另一扇就落闸。」',
      options: [enter('enter', selected), enter('flank', second), pass],
    }
  },
}

const melody: RoadEvent = {
  id: 'melody',
  timing: 'adventure',
  group: 'challenge',
  rare: true,
  recruits: [{ species: 'pet_lilumu', source: '目灵祭台 · 守护歌声' }],
  offer({ camp, chapter, openSlots, current }) {
    if (camp || chapter === 0 || openSlots[0] !== current.run.wins) return
    const member = openingMember(current.run)
    if (!member) return
    function sing(singer: NonNullable<typeof member>, key: string): EventOption {
      return {
        ...accept(key, '让' + singer.name + '接唱', {
          at: openSlots[0],
          title: '祭台的暗影',
          location: '目灵祭台',
          roster: ['pet_xiaoemo'],
          recruit: 'pet_lilumu',
          detail: singer.name + '首发并存活至胜利',
          objective: { kind: 'protect', member: singer.id },
        }),
        apply: c => ({ ...c, run: moveMember(c.run, singer.id) }),
      }
    }
    const options = [sing(member, 'follow')]
    const echoes = current.run.team.filter(m => m.hp > 0 && m.id !== member.id)
    if (echoes.length)
      options.push(
        page(
          'echo',
          '听听队伍里的和声',
          '利路姆把最后一个音拖得很长。每有一个同伴接上，石阶上的精元就跟着亮一下。小恶魔的影子也跟着转了过来。',
          [...echoes.map(m => sing(m, 'sing-' + m.id)), ...options, pass],
          '改选一名队员首发并保护它',
        ),
      )
    return {
      title: '祭台的歌声',
      speaker: 'pet_lilumu',
      text: '歌声一停，祭台上的精元便暗了下去。利路姆朝' + member.name + '眨了眨眼，又唱了一遍刚才那一句。',
      options: [...options, pass],
    }
  },
}

const thunderTrial = {
  chapter: 5,
  choice: 'fight',
  partners: kaiyi.partners,
  roster: ['pet_bulutuo', 'pet_akanasi', 'pet_huokenuer', 'pet_shahuangniao', 'pet_kaniya', 'pet_feiyasi'],
}
export const thunderFire: RoadEvent = {
  id: 'thunder-fire',
  battle: () => formation,
  pairChallenge: thunderTrial,
  milestone: (run, profile) =>
    chapterFor(run.wins) === thunderTrial.chapter &&
    !profile.unlockedFusions?.includes(kaiyi.species) &&
    !!findPair(run.team, thunderTrial.partners),
  replacesWild: true,
  timing: 'finalChallenge',
  group: 'challenge',
  rare: true,
  offer({ current: { profile, run }, content, chapter, camp, openSlots }) {
    const pair = findPair(run.team, thunderTrial.partners)
    if (
      chapter !== thunderTrial.chapter ||
      !content.fusions.has(kaiyi.species) ||
      camp ||
      openSlots[0] !== run.wins ||
      !pair
    )
      return
    return {
      title: '雷鸣炎破之战',
      cast: [...thunderTrial.partners],
      text: '凯萨数了数擂台对面的挑战者。「六个。你挑哪三个？」雷伊往前走了一步。「都交给我们俩。」',
      options: [
        accept(thunderTrial.choice, '雷伊和凯萨联手应战', {
          at: run.wins,
          title: '雷鸣炎破之战',
          location: '蛮神战场',
          form: 'fixed',
          pair: [pair[0].id, pair[1].id],
          roster: [...thunderTrial.roster],
          detail: profile.unlockedFusions?.includes(kaiyi.species)
            ? '雷伊和凯萨分开出战。双打 2 对 6，无替补，中途不休整。获胜得高级扭蛋券 ×1，两只各得 1 颗糖果。失败可继续远征。'
            : '双打 2 对 6，无替补，中途不休整。胜利永久解锁凯伊合体，失败可继续远征。',
        }),
        pass,
      ],
    }
  },
  reward(current, _stage, _def, content) {
    const { profile } = current
    const unlocked = profile.unlockedFusions ?? []
    if (!unlocked.includes(kaiyi.species))
      return { ...current, profile: { ...profile, unlockedFusions: [...unlocked, kaiyi.species] } }

    const tickets = { ...profile.tickets, premium: profile.tickets.premium + 1 }
    const collection = { ...profile.collection }
    for (const species of thunderTrial.partners) {
      const family = content.forSpecies(species)!.id
      const entry = collection[family]
      collection[family] = { ...entry, candy: entry.candy + 1 }
    }
    return { ...current, profile: discoverExpeditionItems({ ...profile, tickets, collection }, ['voucher.premium']) }
  },
}

export const expeditions: readonly RoadEvent[] = [grass, water, thunder, ray, kaiser, ingvar, melody, thunderFire]

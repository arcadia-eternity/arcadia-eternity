import { guestReply } from './guestGifts'
import { contest, stoneDoor, knows, note, scout, page } from './series'
import { guestStories, fishingLesson } from './guestStories'
import { getRecallChoices } from './memory'
import { chipRewards, type ChipLevels } from './chips'
import { researchOptions, growthEvents } from './growthEvents'
import { expeditions, pass, invasion, phantom } from './expeditions'
import { challengeEvents } from './challenges'
import { bountyEvents } from './bounties'
import { companionEvents } from './companionEvents'
import { letterEvents } from './letters'
import { fieldNoteEvents } from './fieldNotes'
import { routeEvents } from './routeEvents'
import { remainingEvents } from './remainingEvents'
import { collect } from '../profile/profile'
import type { EventOption, EventContext, RoadEvent } from '../world/events'
import { breaks } from '../world/registry'
import { encounterFor } from '../world/roster'
import { exits, seahorseEscort, seahorseGuide, seahorseJourney } from '../world/schedule'
import type { Member, Journey } from '../run/state'

function change(c: Journey, key: string, apply: (member: Member) => Member) {
  const team = c.run.team.map(m => (m.id === key ? apply(m) : m))
  return { ...c, run: { ...c.run, team } }
}
function share(
  { content, current, world, region }: EventContext,
  key: string,
  label: string,
  species: string,
): EventOption {
  const family = content.forSpecies(species)
  if (!family || family.finale) throw Error('Invalid event guest')
  const name = world.name(species)
  const level = Math.min(...current.run.team.map(m => m.level))
  const [guest] = encounterFor(content, current.run, {
    id: key,
    kind: 'wild',
    location: key,
    region,
    roster: [species],
    level,
  }).enemies
  return {
    key,
    label,
    detail: name + (current.run.team.length < 6 ? ' · 加入队伍' : ' · 送往收藏'),
    apply(c) {
      const profile = collect(
        content,
        c.profile,
        { family: family.id, ivs: guest.ivs, nature: guest.nature },
        'capture',
        world.region(region).name + ' · ' + label,
      )
      return {
        ...c,
        profile,
        run: {
          ...c.run,
          recruited: [...new Set([...(c.run.recruited ?? []), family.id])],
          team: c.run.team.length < 6 ? [...c.run.team, guest] : c.run.team,
        },
      }
    },
  }
}
function heal(ctx: EventContext, label: string): EventOption[] {
  return ctx.current.run.team
    .filter(m => m.hp < 1)
    .map(m => ({
      key: 'heal-' + m.id,
      label: label + ' · ' + m.name,
      detail: m.hp === 0 ? '复活至 100% 体力' : Math.ceil(m.hp * 100) + '% → 100%',
      apply: c => change(c, m.id, m => ({ ...m, hp: 1 })),
    }))
}
const kitchen: RoadEvent = {
  id: 'kitchen',
  recruits: ['pet_binghutun', 'pet_nuoji'].map(species => ({ species, source: '草目 · 七味小厨' })),
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'grass') return
    return {
      title: '七味小厨',
      text: '灶台边有一串湿脚印，墙角传来鼾声。只剩一份食材。',
      weight: 8,
      options: [
        share(ctx, 'salad', '做冷盘', 'pet_binghutun'),
        share(ctx, 'cake', '烤饼', 'pet_nuoji'),
        ...heal(ctx, '煮汤'),
      ],
    }
  },
}
const sandBottle: RoadEvent = {
  id: 'sand-bottle',
  rare: true,
  recruits: [{ species: 'pet_lulu', source: '沙爪 · 时沙之瓶的思念' }],
  offer(ctx) {
    const { world, content, current, region, camp } = ctx
    if (camp || region !== 'sand' || current.run.wins >= 40 || current.run.relics.hourglass) return
    const options: EventOption[] = [
      {
        key: 'keep',
        label: '留下时沙之瓶',
        detail: '提前锁品质 · 每区一次免费普通重抽',
        apply: c => ({
          ...c,
          run: { ...content.rewards.grantRelic(c.run, 'hourglass'), regionalReroll: { since: c.run.wins } },
        }),
      },
    ]
    const species = 'pet_luboli'
    const form = content.index.getSpecies(species)
    const name = world.name(species)
    for (const member of current.run.team) {
      if (member.species !== 'pet_lulu') continue
      options.push({
        key: member.id,
        label: '唤醒' + member.name,
        detail: '进化为' + name + ' · 消耗瓶中沙',
        apply: c =>
          change(c, member.id, m => ({
            ...m,
            species,
            name,
            ability: form.ability[0],
            blessing: undefined,
            emblem: m.emblem && form.emblem.includes(m.emblem) ? m.emblem : undefined,
          })),
      })
    }
    if (options.length === 1) options.push(share(ctx, 'guest', '收集六颗温暖之心，唤醒鲁鲁', 'pet_lulu'))
    return { title: '时沙之瓶的思念', text: '三八跑道线上，鲁鲁伸出手，指向兰德留下的那瓶沙。', weight: 8, options }
  },
}
const guardian: RoadEvent = {
  id: 'false-guardian',
  followUp: 'trace-grass',
  rare: true,
  allowNoSlot: true,
  offer({ content, world, region, camp, openSlots, current, chapter }) {
    if (camp || region !== 'grass') return
    const trial =
      current.run.contract?.id === 'trace-grass' && current.run.contract.since === current.run.wins
        ? world.region(region).trial
        : undefined
    const options: EventOption[] = [
      { key: 'patrol', label: '请酋长守住雕像', detail: '侦察本区剩余野生遭遇', apply: c => scout(c, chapter) },
    ]
    if (openSlots[0] === current.run.wins)
      options.push({
        key: 'pursue',
        label: '追到异蘑谷',
        detail: '缴获制服 · 50% 遭遇帝国伏兵' + (trial ? ' · ' + world.name(trial.species) + '试炼保留' : ''),
        apply: c => note(c, 'uniform'),
      })
    if (
      !current.run.contract &&
      options.length > 1 &&
      current.run.team.some(m => content.forSpecies(m.species)?.starter === 'pet_fala')
    )
      options.push(
        page(
          'dream',
          '让法拉重现梦境',
          '多罗：「它过桥的时候，地上连个脚印都没有！」桥洞下，重甲独角和青蜂正等着你们。',
          [...options],
          '查看伏兵阵容',
        ),
      )
    return {
      title: '真假守护兽',
      text:
        '多罗：「队长！梦里神兽叫大家过桥！」巴蒂：「胡说，明明只叫咱们过桥，族人留在雕像……」桥对面的神兽，正重复着多罗那半句话。' +
        (trial ? '半册日志已收好，原试炼保留。' : ''),
      weight: 8,
      options,
    }
  },
  ambush({ world, stop, rng, choice }) {
    if (stop.region !== 'grass' || !['pursue', 'track'].includes(choice) || rng.nextInt(0, 1) === 0) return
    // Rebuild the precise pre-contract ambush when loading an existing fight.
    // New expeditions can only choose 'pursue'.
    if (choice === 'track') {
      const guards = rng.shuffle([...world.region(stop.region).common]).slice(0, 2)
      return { name: '萨伦帝国伏兵', location: '异蘑谷', roster: guards.map(g => world.form(g.species, stop.level)) }
    }
    return { name: '萨伦帝国伏兵', location: '异蘑谷', roster: ['pet_zhongjiadujiao', 'pet_qingfeng'] }
  },
}
const seahorse: RoadEvent = {
  id: 'seahorse',
  milestone: run => run.path?.at(-1) === 'grass' && breaks.slice(1, 4).some(wins => wins === run.wins),
  offer({ camp, region, current, world, content }) {
    const { run } = current
    if (!camp || region !== 'grass' || run.spentInvites?.some(key => key === seahorseEscort || key === seahorseGuide))
      return
    if (!exits(world, run.seed, run.path!, content.rewards.benefits(run).mapRoutes).includes('water')) return
    const remember =
      (key: string) =>
      (c: Journey): Journey => ({
        ...c,
        run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), key] },
      })
    const escort: EventOption = {
      key: 'escort',
      label: '吹一声，沿岸慢慢找',
      detail: '锁定水脉 · 五兄弟团聚后可打捞八音盒',
      apply: remember(seahorseEscort),
    }
    const guide: EventOption = {
      key: 'guide',
      label: '把哨子交给向导',
      detail: '自由选路 · 下次扎营收到合照',
      apply: remember(seahorseGuide),
    }
    const options = [escort]
    if (!run.tailwind)
      options.push(
        page(
          'whistle',
          '听听芦苇丛里的回音',
          '一声长哨，岸边就有小尾巴拍水。两声短哨，五道水纹齐刷刷指向急流。多罗按住帽子。「走这边可捞不着水底的东西啦！」',
          [
            {
              key: 'rapids',
              label: '吹两声，走急流',
              detail: '锁定水脉 · 首战首发速度 +1 级 · 错过八音盒',
              apply(c) {
                const next = note(escort.apply(c), 'seahorse-rapids')
                return { ...next, run: { ...next.run, tailwind: true } }
              },
            },
            escort,
            guide,
          ],
          '可走急流，换取首战速度',
        ),
      )
    options.push(guide)
    return {
      title: '迷途的小海马',
      text: '水仙草界，一只小海马把通讯哨塞到多罗手里。「我留下来陪它！」多罗马上把哨子递给你。「队长，另外五个就拜托你了！」',
      options,
    }
  },
}
const bottle: RoadEvent = {
  id: 'bottle',
  once: 'wish-bottle',
  milestone: run => seahorseJourney(run)?.reunited === true,
  recruits: [{ species: 'pet_ruike', source: '水脉 · 漩涡谷地的许愿瓶' }],
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'water') return
    const { content, current, world, chapter } = ctx
    const { run } = current
    const escort = seahorseJourney(run)
    if (escort?.passengers && !escort.reunited) return
    const options: EventOption[] = []
    const guest = content.forSpecies('pet_ruike')
    if (guest && !run.recruited?.includes(guest.id) && !run.team.some(m => content.forSpecies(m.species) === guest)) {
      const buoy = share(ctx, 'buoy', '把瓶子系回浮标', 'pet_ruike')
      options.push({ ...buoy, apply: c => note(buoy.apply(c), 'buoy-knot') })
    }
    if (exits(world, run.seed, run.path!, content.rewards.benefits(run).mapRoutes).length)
      options.push({
        key: 'map',
        label: '循海图探路',
        detail: '预览下次选区各条航线的野生遭遇',
        apply: c => ({
          ...c,
          run: { ...c.run, scoutedUntil: Math.max(c.run.scoutedUntil ?? 0, breaks[chapter + 2]) },
        }),
      })
    const rapids = knows(run, 'seahorse-rapids')
    if (escort?.reunited && !rapids) {
      options.push(
        page(
          'music',
          '捞起瓶底挂着的八音盒',
          '瑞克克抱紧瓶子。「主人还差一个愿望。安德想让兰德听一听这支曲子。」最小的海马顶了顶发条，水底亮起一串气泡。',
          [
            {
              key: 'play',
              label: '把曲子送给兰德',
              detail: '普通扭蛋券 ×1 · 把瓶子和海图留给瑞克克',
              apply: c => ({
                ...c,
                profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
              }),
            },
            ...options,
          ],
          '听听瓶中最后一个愿望，可改领普通扭蛋券',
        ),
      )
    }
    return {
      title: '漩涡谷地的许愿瓶',
      text:
        (escort?.reunited
          ? '五兄弟从狂暴漩涡带回了遗失的瓶子。多罗揉着眼睛。「我没哭！' +
            (rapids ? '急流溅的！」' : '是它们拍水拍的！」瓶底还系着一个小盒子。')
          : '一只许愿瓶漂到了岸边。') + '海图背面的涂鸦指向瑞克常去的钓点。',
      weight: 8,
      options,
    }
  },
}
function heat(id: string, region: string, name: string, place: string, species: string, activity: string): RoadEvent {
  const title = '凤凰杯' + name + '赛'
  return {
    id,
    ...(id === 'phoenix-fishing' && {
      milestone: (run: Journey['run']) => !!knows(run, 'buoy-knot') && run.path?.at(-1) === 'water',
      replacesWild: true,
    }),
    rare: true,
    recruits: [
      { species, source: place + ' · ' + title },
      { species: 'pet_fenni', source: '凤凰杯决赛' },
    ],
    offer(ctx) {
      if (ctx.camp || ctx.region !== region) return
      if (ctx.openSlots[0] !== ctx.current.run.wins) return
      return { title, ...contest(ctx, id, place, share(ctx, 'fruit', activity, species)) }
    },
  }
}
const contests = [
  heat('garden', 'bug', '种植', '水仙溪口', 'pet_bifu', '把花留给没上场的碧芙'),
  heat('phoenix-fishing', 'water', '钓鱼', '漩涡谷地', 'pet_ruike', '剪线捞瓶'),
  heat('phoenix-kitchen', 'fire', '烹饪', '焰之森', 'pet_loulan', '给楼兰留个座位'),
]

const bazaar: RoadEvent = {
  id: 'bazaar',
  offer({ camp, region, current, content, rng }) {
    if (camp || region !== 'ground' || current.run.wins <= breaks[2]) return
    const { run } = current
    const { rewards } = content
    const tender = rng.shuffle(
      rewards.items.filter(r => r.category === 'relic' && r.rarity === 'common' && run.relics[r.id] > 0),
    )[0]
    if (!tender) return
    const moves = rng.shuffle(rewards.items.filter(r => r.gem && r.bind?.mode === 'choice'))
    for (const gem of moves) {
      const targets = rng.shuffle(gem.targets(run).filter(t => !gem.offerWhen || gem.offerWhen(t)))
      const target = targets[0]
      if (!target) continue
      const [member] = target.split('/')
      const owner = run.team.find(m => m.id === member)!
      const swaps = targets
        .filter(t => t.startsWith(member + '/'))
        .map((target, i): EventOption => ({
          key: 'swap-' + i,
          label: owner.name + ' · ' + gem.title,
          rewardId: gem.id,
          skill: target.slice(member.length + 1),
          detail: gem.detail,
          apply(c) {
            const relics = { ...c.run.relics }
            if (!relics[tender.id] || !gem.targets(c.run).includes(target)) throw Error('Invalid bazaar exchange')
            if (--relics[tender.id] === 0) delete relics[tender.id]
            const next = { ...c, run: { ...c.run, relics } }
            return gem.apply(next, target, rewards.benefits(next.run))
          },
        }))
      return {
        title: '地下黑市',
        text: '交出一件遗物换取改造。失去 ' + tender.title,
        options: [...swaps, pass],
        weight: 8,
      }
    }
  },
}
const forge: RoadEvent = {
  id: 'forge',
  offer({ content, current, camp, region, rng }) {
    if (camp || current.run.wins <= breaks[2]) return
    const run = current.run
    const options: EventOption[] = []
    const gems = content.rewards.items.filter(i => i.gem && i.bind?.mode === 'choice')
    for (const m of rng.shuffle([...run.team])) {
      const picks = rng.shuffle(
        gems.flatMap(g =>
          g
            .targets(run)
            .filter(t => t.startsWith(m.id + '/') && (!g.offerWhen || g.offerWhen(t)))
            .map(t => ({ g, t })),
        ),
      )
      if (!picks.length) continue
      const { g } = picks[0]
      for (const { t } of picks.filter(p => p.g === g))
        options.push({
          key: 'forge-' + options.length,
          label: m.name + ' · ' + g.title,
          detail: g.detail,
          rewardId: g.id,
          skill: t.slice(m.id.length + 1),
          apply: c => g.apply(c, t, content.rewards.benefits(c.run)),
        })
      if (options.length >= 2) break
    }
    return { title: region === 'wind' ? '风涡工房' : '流动工房', text: '缇姆从废料里拆出一枚还能用的零件。', options }
  },
}
const shelter: RoadEvent = {
  id: 'shelter',
  offer(ctx) {
    if (ctx.camp) return
    return { title: '林间泉眼', text: '泉眼里还剩一捧清水。', options: heal(ctx, '饮水') }
  },
}
function campEvent(chipLevels: ChipLevels): RoadEvent {
  return {
    id: 'camp',
    repeatable: true,
    offer(ctx) {
      const { content, current, world, camp, chapter } = ctx
      if (!camp) return
      const { run } = current
      const options: EventOption[] = []
      const missed = run.missed
      if (content.companions.dream(run) && chapter < 5 && missed && missed.wins > breaks[chapter]) {
        options.push({
          key: 'dream',
          label: '入梦 · ' + world.name(missed.species),
          detail: '替换下一场普通野战',
          apply: c => ({
            ...c,
            run: { ...c.run, dream: { wins: run.wins, species: missed.species, source: missed.wins } },
          }),
        })
      }
      options.push(...researchOptions(ctx))
      for (const m of run.team) {
        if (getRecallChoices(content, current, m.id).length)
          options.push({
            key: 'recall/' + m.id,
            label: m.name + ' · 使用回忆蘑菇',
            rewardId: 'memory-mushroom',
            apply: c =>
              content.rewards
                .item('memory-mushroom')
                .apply(c, m.id, { ...content.rewards.benefits(c.run), extraRecall: 0 }, content),
          })
      }
      const nameOf = (id: string) => (content.forSpecies(id) ? world.name(id) : id)
      for (const chip of chipRewards(content.index, nameOf, chipLevels)) {
        for (const key of chip.targets(run)) {
          const m = run.team.find(m => m.id === key)!
          options.push({
            key: key + '/' + chip.id.slice('chip.'.length),
            chip: { member: m.id, species: chip.id.slice('chip.'.length) },
            rewardId: chip.id,
            label: m.name + ' · ' + chip.title,
            detail: chip.detail,
            apply: c => chip.apply(c, key, content.rewards.benefits(c.run)),
          })
        }
      }
      const reward = content.rewards.item('emblem')
      for (const target of reward.targets(run)) {
        const [key, ...parts] = target.split('/')
        const m = run.team.find(m => m.id === key)!
        options.push({
          key: target,
          label: m.name + ' · ' + (m.emblem ? '更换纹章' : '装备纹章'),
          emblem: parts.join('/'),
          apply: c => reward.apply(c, target, content.rewards.benefits(c.run)),
        })
      }
      return { title: '篝火营地', text: '天亮前还能整备一次。', options }
    },
  }
}
export function standardEvents(chipLevels: ChipLevels, families?: ReadonlyMap<string, string>): RoadEvent[] {
  return [
    kitchen,
    guardian,
    sandBottle,
    seahorse,
    bottle,
    ...contests,
    stoneDoor,
    bazaar,
    forge,
    shelter,
    ...expeditions,
    ...(families?.has(phantom) ? [invasion] : []),
    ...bountyEvents,
    ...challengeEvents,
    ...companionEvents,
    ...letterEvents,
    ...fieldNoteEvents,
    ...routeEvents,
    ...remainingEvents,
    ...growthEvents,
    campEvent(chipLevels),
    ...(families ? [fishingLesson, guestStories, guestReply] : []),
  ]
}

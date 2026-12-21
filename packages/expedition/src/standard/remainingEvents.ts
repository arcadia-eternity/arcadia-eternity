import { upgrade } from './challenges'
import { redBaitCatch } from './guestStories'
import { knows, note, page, scout } from './series'
import { guardianWarning } from './guardians'
import type { EventOption, RoadEvent, Stage } from '../world/events'
import { exits, firstTrialChapter, schedule } from '../world/schedule'
import { breaks } from '../world/registry'
import { guardianSpecies, join, remember } from './growthEvents'
import { pass, storySlots } from './expeditions'

const prophecy: RoadEvent = {
  id: 'prophecy-fragments',
  once: 'prophecy-fragments',
  rare: true,
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.camp ||
      ctx.region !== 'water' ||
      ctx.chapter + 1 < firstTrialChapter ||
      ctx.chapter >= 3 ||
      run.routeErrand ||
      !ctx.content.forSpecies(guardianSpecies)
    )
      return
    if (!exits(ctx.world, run.seed, run.path!, true).includes('grass')) return
    const restore: EventOption = {
      key: 'restore',
      label: '留下「治好我的身体」',
      detail: '下一区可选草目试炼 · 或为一名伤员恢复 50% 体力',
      apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'prophecy', chapter: ctx.chapter + 1 } } }),
    }
    const trade: EventOption = {
      key: 'trade',
      label: '用残页换一张扭蛋券',
      detail: '普通扭蛋券 ×1',
      apply: c => ({
        ...c,
        profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
      }),
    }
    return {
      title: '目灵兽预言残页',
      text: '占卜婆婆捞起一页约瑟日志。「艾德华求目灵兽治好他的身体。瞧，他把这行字划掉了。」水渍下还有一行更深的笔迹。',
      options: [
        restore,
        page(
          'ink',
          '迎着光看第二行',
          '「再给我力量，好让他们也像拥戴哥哥那样拥戴我。」婆婆把纸翻了个面。「两行字叠在一起，拓下来只能留一行。你要哪句？」',
          [
            restore,
            {
              key: 'power',
              label: '拓下「给我力量」',
              detail: '下一区可选草目试炼 · 或使下一战初怒 +30（不叠加）',
              apply: c => note(restore.apply(c), 'prophecy-power'),
            },
            trade,
            pass,
          ],
          '另一行可换取初怒，仍可前往草目',
        ),
        trade,
        pass,
      ],
    }
  },
}

const prophecyArrival: RoadEvent = {
  id: 'prophecy-arrival',
  once: 'prophecy-arrival',
  contracts: true,
  milestone: run => run.routeErrand?.kind === 'prophecy' && run.wins === breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const { run } = ctx.current
    if (run.routeErrand?.kind !== 'prophecy' || run.wins !== breaks[run.routeErrand.chapter] + 1) return
    const site = ctx.world.region(ctx.region).trial
    const at = ctx.openSlots.find(at => at > run.wins)
    const power = knows(run, 'prophecy-power')
    const choices: EventOption[] = []
    const grass = ctx.region === 'grass'
    const claimed = run.spentInvites?.includes('trace-grass')
    const canTrack =
      ctx.chapter >= firstTrialChapter && grass && site?.species === guardianSpecies && at !== undefined && !claimed
    if (canTrack) {
      const detail = [guardianWarning(guardianSpecies), '全队倒下则结束远征', '胜利后全队复活并回满体力，可招募目灵兽']
        .filter(Boolean)
        .join(' · ')
      choices.push({
        key: 'track',
        label: '把残页嵌回目灵祭台',
        detail: '第 ' + (at + 1) + ' 战前可谢绝 · ' + detail,
        apply: c => c,
        contract: {
          once: 'trace-grass',
          stages: [
            {
              at,
              title: '目灵兽的试炼',
              location: site.location,
              roster: [guardianSpecies],
              challenge: true,
              optional: true,
              recruit: guardianSpecies,
              detail,
            },
          ],
        },
      })
    }
    const cost = canTrack ? ' · 放弃这次试炼邀请' : ''
    if (power && !run.nextRage)
      choices.push({
        key: 'rage',
        label: '念出求取力量的愿望',
        detail: '下一战初怒 +30' + cost,
        apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
      })
    if (!power)
      for (const member of run.team.filter(m => m.hp < 1))
        choices.push({
          key: member.id,
          label: '替' + member.name + '许下康复的愿望',
          detail: (member.hp ? '恢复 50% 体力' : '复活至 50% 体力') + cost,
          apply: c => ({
            ...c,
            run: {
              ...c.run,
              team: c.run.team.map(m => (m.id === member.id ? { ...m, hp: Math.min(1, m.hp + 0.5) } : m)),
            },
          }),
        })
    const place = canTrack
      ? '祭台上正好缺了这一角。'
      : !grass
        ? '草目已经远了。隔着纸，仍能摸到艾德华用力写下的字迹。'
        : claimed
          ? '祭台上的日志已经补齐了。'
          : '通往祭台的路封住了。'
    choices.push({ ...pass, label: '把残页夹回日志' })
    return {
      title: '残页的归处',
      text:
        place +
        (power ? '「给我力量。」纸上的墨迹像脉搏一样跳动。' : '「治好我的身体。」被划掉的那一行，又慢慢浮了出来。'),
      options: choices,
    }
  },
}

const determination: RoadEvent = {
  id: 'determination',
  contracts: true,
  rare: true,
  recruits: [{ species: 'pet_ailixisi', source: '微光湖畔 · 一百次方决心' }],
  offer(ctx) {
    const slots = storySlots(ctx)
    if (ctx.camp || ctx.region !== 'psychic' || slots.length < 2 || !ctx.content.forSpecies('pet_ailixisi')) return
    const stage: Stage = {
      at: slots[0],
      title: '艾丽希斯的试炼',
      location: '微光湖畔',
      roster: ['pet_ailixisi'],
      challenge: true,
      recruit: 'pet_ailixisi',
      objective: { kind: 'limit', turns: 10 },
      detail: '10 回合内战胜艾丽希斯，证明决不放弃后招募。',
    }
    return {
      title: '一百次方决心',
      speaker: 'pet_ailixisi',
      text: '微光湖畔的水面一次次恢复平静。艾丽希斯给出最后的考验，看看你是否会在落后时继续坚持。',
      options: [
        {
          key: 'challenge',
          label: '接受试炼',
          detail: '先撑过 3 回合，再决定是否接受终试',
          apply: c => c,
          contract: {
            stages: [
              {
                ...stage,
                title: '湖畔初试',
                challenge: false,
                recruit: undefined,
                objective: { kind: 'retreat', turns: 3 },
                detail: '撑过 3 回合或击败艾丽希斯',
              },
              { ...stage, at: slots[1], optional: true },
            ],
          },
        },
        pass,
      ],
    }
  },
}

const champions: RoadEvent = {
  id: 'track-champions',
  once: 'track-champions',
  contracts: true,
  rare: true,
  recruits: [{ species: 'pet_mogu', source: '三八跑道线 · 双雄战' }],
  offer(ctx) {
    const slots = storySlots(ctx)
    if (ctx.camp || ctx.region !== 'sand' || slots.length < 2) return
    const { content, current, world } = ctx
    const pairs = [
      { key: 'partner', roster: ['pet_shahuangniao', 'pet_juchuimogu'], recruit: 'pet_mogu' },
      { key: 'emblem', roster: ['pet_shahuangniao', 'pet_juchuimogu'] },
    ]
    if (!pairs[0].roster.every(s => content.forSpecies(s)) || !content.forSpecies('pet_mogu')) return
    const emblem = content.rewards.items.find(item => item.id === 'emblem')
    const target = emblem?.targets(current.run)[0]
    const recipient = current.run.team.find(m => target?.startsWith(m.id + '/'))
    const options: EventOption[] = pairs
      .filter(p => p.recruit || target)
      .map(p => ({
        key: p.key,
        label: p.recruit ? '为莫古而战' : '为纹章而战',
        detail: [
          p.roster.map(world.name).join(' → '),
          p.recruit ? '胜利后招募莫古' : recipient?.name + ' · 获得纹章',
        ].join(' · '),
        apply: c => c,
        contract: {
          stages: p.roster.map((species, i) => ({
            at: slots[i],
            title: world.name(species),
            location: '三八跑道线',
            roster: [species],
            detail: i === 0 ? '第一轮单打' : p.recruit ? '胜利后招募莫古' : '用许愿瓶兑换纹章',
            ...(i === 1 && p.recruit && { recruit: p.recruit }),
          })),
        },
      }))
    return {
      title: '三八双雄战',
      text: '跑道两端各点亮了一盏灯。赢下两轮，便可带走选定的奖励。',
      options: [...options, pass],
    }
  },
  reward(c, i, stage, content) {
    if (i !== 1 || stage.recruit) return c
    const emblem = content.rewards.items.find(item => item.id === 'emblem')
    const target = emblem?.targets(c.run)[0]
    return emblem && target ? emblem.apply(c, target, content.rewards.benefits(c.run)) : c
  },
}

const dawn: RoadEvent = {
  id: 'satan-dawn',
  once: 'satan-dawn',
  rare: true,
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'ground' || !ctx.content.forSpecies('pet_sadan')) return
    const note = '七日破晓 · 忏悔魔芯照出了冥王失落的记忆。'
    if (ctx.current.profile.discoveries?.some(n => n.species === 'pet_sadan' && n.source === note)) return
    return {
      title: '冥王七日破晓',
      text: '忏悔魔芯里，撒旦背对着初升的太阳。身后是他走过的黑夜，脚下的影子一直伸到群山尽头。魔芯裂了，只够再看一眼。',
      options: [
        {
          key: 'read',
          label: '看他如何熬过第七夜',
          detail: '登记撒旦异闻 · 优质扭蛋券 ×1',
          apply(c) {
            const next = remember(c, 'pet_sadan', note)
            return {
              ...next,
              profile: { ...next.profile, tickets: { ...next.profile.tickets, plus: next.profile.tickets.plus + 1 } },
            }
          },
        },
        {
          key: 'shadow',
          label: '沿他的影子看清前路',
          detail: '登记撒旦异闻 · 侦察本区剩余野生遭遇 · 下一战初怒 +30（不叠加）',
          apply(c) {
            const next = scout(remember(c, 'pet_sadan', note), ctx.chapter)
            return { ...next, run: { ...next.run, nextRage: 30 } }
          },
        },
        pass,
      ],
    }
  },
}

const baitFlag = 'fire-fishing-bait'
const bait: RoadEvent = {
  id: 'fire-bait',
  once: 'fire-bait',
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'fire' || !ctx.content.forSpecies('pet_mika')) return
    const end = breaks[ctx.chapter + 1] - 1
    const run = ctx.current.run
    if (
      !Array.from({ length: end - run.wins }, (_, i) => run.wins + i + 1).some(
        at => schedule(ctx.world, { ...run, wins: at - 1 }, run.path!)[0].location === '赤链山脉',
      )
    )
      return
    const red = redBaitCatch(ctx)
    return {
      title: '辛勤鱼饵',
      text: '渔夫往钩上撒了一撮金粉。「只剩一根线。钓金鱼小米就把它留在这里，过山时记得回来收竿。」',
      options: [
        {
          key: 'take',
          label: '挂上金粉饵',
          detail: '经过赤链山脉后收画 · 登记米咔异闻',
          apply: c => ({
            ...c,
            run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), baitFlag] },
          }),
        },
        ...(red
          ? [red]
          : [
              {
                key: 'water',
                label: '把鱼饵撒向上游',
                detail: '沿鱼群侦察本区剩余野生遭遇',
                apply: (c: typeof ctx.current) => scout(c, ctx.chapter),
              },
            ]),
        pass,
      ],
    }
  },
}
const fish: RoadEvent = {
  id: 'fire-fishing',
  once: 'fire-fishing',
  milestone: run => !!run.spentInvites?.includes(baitFlag),
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.region !== 'fire' ||
      !run.spentInvites?.includes(baitFlag) ||
      schedule(ctx.world, { ...run, wins: run.wins - 1 }, run.path!)[0].location !== '赤链山脉'
    )
      return
    return {
      title: '赤链山脉的金鱼小米',
      text: '鱼线突然绷紧。金鱼小米跃出水面，水花照亮了劳动节米咔的纪念画。',
      options: [
        {
          key: 'record',
          label: '收起纪念画',
          detail: '登记米咔异闻',
          apply: c => remember(c, 'pet_mika', '赤链山脉 · 金鱼小米与劳动节米咔'),
        },
      ],
    }
  },
}

const bladeMaterial = 'imperial-blade-ore'
const imperialBlade: RoadEvent = {
  id: 'imperial-blade',
  once: 'imperial-blade',
  rare: true,
  offer(ctx) {
    const { current, region, camp } = ctx
    if (camp || !['ground', 'fire'].includes(region)) return
    const other = region === 'ground' ? 'fire' : 'ground'
    if (current.run.path!.includes(other)) return
    const [rough] = upgrade(ctx)
    const forge = other === 'fire' ? '火幻的熔炉' : '地月的锻台'
    const gem = ctx.content.rewards.items.find(item => item.id === 'aim.spark')
    return {
      title: '帝王之剑 · 第一块矿料',
      text:
        '工匠拿小锤敲了敲接缝。「整块带去' +
        forge +
        '，正好能合一炉。' +
        (rough ? '要是现在就用，我只能顺着这道缝打。' : '') +
        '」',
      options: [
        {
          key: 'take',
          label: '保留整块矿料',
          detail: '抵达' + forge + '后可为适用招式淬炼' + (gem?.title ?? '宝石'),
          apply: c => ({
            ...c,
            run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), bladeMaterial + '/' + other] },
          }),
        },
        ...(rough
          ? [
              {
                ...rough,
                key: 'rough',
                label: '当场粗锻 · ' + rough.label,
                detail: rough.detail + ' · 消耗矿料，放弃合炉',
              },
            ]
          : []),
        pass,
      ],
    }
  },
}
const finishBlade: RoadEvent = {
  id: 'imperial-blade-finish',
  once: 'imperial-blade-finish',
  milestone: run => !!run.spentInvites?.includes(bladeMaterial + '/' + run.path?.at(-1)),
  offer({ camp, current, region, content }) {
    if (camp || !current.run.spentInvites?.includes(bladeMaterial + '/' + region)) return
    if (current.run.wins <= breaks[2]) return
    const gem = content.rewards.items.find(item => item.id === 'aim.spark')
    const options = (gem?.targets(current.run) ?? [])
      .filter(t => !gem?.offerWhen || gem.offerWhen(t))
      .map((target, i) => {
        const [owner, skill] = target.split('/')
        return {
          key: 'forge-' + i,
          rewardId: gem!.id,
          label: current.run.team.find(m => m.id === owner)!.name + ' · ' + gem!.title,
          skill,
          detail: gem!.detail,
          apply: (c: typeof current) => gem!.apply(c, target, content.rewards.benefits(c.run)),
        }
      })
    if (!options.length) return
    return { title: '帝王之剑 · 合炉', text: '两地的矿料在炉火里熔到一起。火星落进淬炼槽。', options }
  },
}

const yiteOrigin = '乌黑矿坑 · 伊特身世之谜'
const yiteTrail: RoadEvent = {
  id: 'yite-trail',
  once: 'yite-trail',
  rare: true,
  recruits: [{ species: 'pet_yite', source: yiteOrigin }],
  offer(ctx) {
    const { current, content, camp, region } = ctx
    const family = content.forSpecies('pet_yite')
    if (camp || region !== 'ground' || !family) return
    const yites = current.run.team.filter(m => content.forSpecies(m.species) === family)
    const choices: EventOption[] = []
    if (!yites.length) choices.push(join(ctx, 'pet_yite', yiteOrigin, 'adopt', '邀请伊特同行'))
    for (const chip of content.rewards.items.filter(item => ['chip.pet_yite', 'chip.pet_anyite'].includes(item.id))) {
      for (const id of chip.targets(current.run)) {
        const member = yites.find(m => m.id === id)
        if (!member) continue
        choices.push({
          key: chip.id + '/' + id,
          rewardId: chip.id,
          label: member.name + ' · ' + chip.title,
          detail: chip.detail,
          apply: c => chip.apply(c, id, content.rewards.benefits(c.run)),
        })
      }
    }
    if (!choices.length) return
    return {
      title: '伊特身世之谜',
      speaker: 'pet_yite',
      text: '矿道的碎钻一路延伸到石门前。伊特认出了弟弟留下的记号。',
      options: [...choices, pass],
    }
  },
}

export const remainingEvents: readonly RoadEvent[] = [
  prophecy,
  prophecyArrival,
  determination,
  champions,
  dawn,
  bait,
  fish,
  imperialBlade,
  finishBlade,
  yiteTrail,
]

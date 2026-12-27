import { StatType, trainingLimits } from '@arcadia-eternity/const'
import type { Run, Journey } from '../run/state'
import type { EventOption, RoadEvent } from '../world/events'
import { knows, note, page, scout } from './series'
import { pass } from './expeditions'
import { join, remember } from './growthEvents'
import { breaks } from '../world/registry'
import { chapterFor, exits } from '../world/schedule'

const greenMark = 'friendship-green'
const friendship: RoadEvent = {
  id: 'friendship',
  timing: 'meeting',
  once: 'friendship',
  offer({ camp, content, current, region, world }) {
    const { run } = current
    if (
      camp ||
      region !== 'grass' ||
      !content.forSpecies('pet_daidaokui') ||
      !content.forSpecies('pet_maimaidi') ||
      !exits(world, run.seed, run.path!, true).includes('water')
    )
      return
    const options: EventOption[] = []
    for (const stat of [StatType.hp, StatType.spe] as const) {
      const green = stat === StatType.spe
      const paint = (c: Journey) => {
        const marked = note(c, 'friendship-pollen')
        return green ? note(marked, greenMark) : marked
      }
      const targets: EventOption[] = run.team.flatMap(m => {
        const gain = effort(m, stat)
        if (gain <= 0) return []
        return [
          {
            key: m.id,
            label: m.name,
            detail: (green ? '速度' : '体力') + '学习力 +' + gain,
            apply: (c: Journey) =>
              paint({
                ...c,
                run: {
                  ...c.run,
                  team: c.run.team.map(t =>
                    t.id === m.id ? { ...t, evs: { ...t.evs, [stat]: t.evs[stat] + gain } } : t,
                  ),
                },
              }),
          },
        ]
      })
      if (targets.length)
        options.push(
          page(
            green ? 'green' : 'orange',
            green ? '调出绿色花粉' : '调出橙色花粉',
            '呆呆葵在最后一排针孔旁按了朵小花。「要是它哪天回来了，一眼就能看见！」它把剩下的花粉捧给你。',
            [...targets, pass],
            (green ? '速度' : '体力') + '学习力最多 +10 · 开通前往水脉的航线',
          ),
        )
    }
    if (!options.length) return
    return {
      speaker: 'pet_daidaokui',
      title: '不曾见面的友谊',
      text: '荆棘林的老树上，一排花瓣挨着一排歪歪扭扭的针孔。最后几朵花旁边却空着。\n「小时候，我每天都来留个记号，给自己壮胆。后来，每天都有谁陪我留一个。」呆呆葵摆开三罐花粉。「它好久没来了。帮我调个它没见过的颜色吧？」',
      options: [...options, pass],
    }
  },
}

const reunionSource = '水仙溪口 · 见证精灵的友情'
const reunited = (run: Run) =>
  !!knows(run, 'friendship-pollen') && run.path?.at(-2) === 'grass' && run.path.at(-1) === 'water'
const reunion: RoadEvent = {
  id: 'friendship-reunion',
  milestone: reunited,
  recruits: ['pet_daidaokui', 'pet_maimaidi'].map(species => ({ species, source: reunionSource })),
  offer(ctx) {
    const {
      current: { run },
      content,
    } = ctx
    if (ctx.camp || !reunited(run)) return
    const color = knows(run, greenMark) ? '绿' : '橙'
    const gifts: EventOption[] = [
      join(ctx, 'pet_daidaokui', reunionSource, 'sunflower', '邀请呆呆葵同行'),
      join(ctx, 'pet_maimaidi', reunionSource, 'cactus', '邀请麦麦迪同行'),
      {
        key: 'pollen',
        label: '让它们再多待一会儿',
        detail: '传说遗物 · 花粉记号 · 每场战斗首次主动换宠时，换入的精灵恢复 15% 最大体力',
        apply: c => ({ ...c, run: content.rewards.grantRelic(c.run, 'pollen-mark') }),
      },
    ]
    const ending =
      '\n草丛里冲出一只呆呆葵，张开双臂挡在麦麦迪身前。「你、你是谁？麦麦迪是我的朋友！我们好不容易才又见面了！不许你欺、欺负它！」\n「……以前明明都是我保护你的。」\n「那这次换我啦！」'
    return {
      title: '见证精灵的友情',
      location: '水仙溪口',
      speaker: 'pet_maimaidi',
      cast: ['pet_maimaidi', 'pet_daidaokui'],
      text:
        '草目与水脉交界的水仙溪口，麦麦迪对着水面使劲收肚子。「我没有发福！！！……呆呆葵看到我变胖会嫌弃我吗？」它一转身，背上一根尖刺还沾着' +
        color +
        '色花粉。',
      options: [
        page(
          'secret',
          '树上的针孔是你扎的？',
          '「嘘！自从那回碰见古斯，它就怕得要命。我每天等它走了才去扎一下，让它知道有人陪它。」麦麦迪压低声音。「你可别告诉它啊。」' +
            ending,
          gifts,
        ),
        page(
          'meet',
          '我认识呆呆葵，带你去见它？',
          '「现在？！等一下！」麦麦迪深吸一口气。「……这样看起来瘦一点了吗？」' + ending,
          gifts,
        ),
      ],
    }
  },
}

function effort(m: Run['team'][number], stat: StatType.hp | StatType.spe) {
  const capacity = trainingLimits.effortTotal - Object.values(m.evs).reduce((a, b) => a + b, 0)
  return Math.min(10, capacity, trainingLimits.effort - m.evs[stat])
}

// Finish letters already sent in earlier saves.
const answered = (run: Run) => !!run.friendship && run.wins >= run.friendship.at
const response: RoadEvent = {
  id: 'friendship-response',
  milestone: answered,
  offer({ current }) {
    const { run } = current
    if (!answered(run)) return
    const target = run.team.find(m => m.id === run.friendship?.member)
    const green = knows(run, greenMark)
    const stat = green ? StatType.spe : StatType.hp
    const amount = target ? effort(target, stat) : 0
    const options: EventOption[] = [
      {
        key: 'read',
        label: '收起回信',
        detail: amount > 0 ? target!.name + (green ? ' · 速度学习力 +' : ' · 体力学习力 +') + amount : undefined,
        apply: c => ({
          ...c,
          run: {
            ...c.run,
            friendship: undefined,
            team: c.run.team.map(m =>
              m.id === target?.id && amount > 0 ? { ...m, evs: { ...m.evs, [stat]: m.evs[stat] + amount } } : m,
            ),
          },
        }),
      },
    ]
    let text = '两个花粉记号挨在一起。信上画了一条小路，绕过荆棘，一直通到你们脚下。'
    if (target && target.hp < 1) {
      text = '「' + target.name + '，你的脚印走到这里就乱了。把花粉抖在伤口上吧，我明天再给你写一封。」'
      options.push({
        key: 'pollen',
        label: '用信上的花粉包扎',
        detail:
          target.name + (target.hp ? ' · 恢复 50% 体力' : ' · 复活至 50% 体力') + (amount > 0 ? ' · 放弃学习力' : ''),
        apply: c => ({
          ...c,
          run: {
            ...c.run,
            friendship: undefined,
            team: c.run.team.map(m => (m.id === target.id ? { ...m, hp: Math.min(1, m.hp + 0.5) } : m)),
          },
        }),
      })
    } else if (target && run.previousLead === target.id) {
      text = '「' + target.name + '，刚才你冲在最前面，我看见啦！」信纸背面画着一个大大的背影。'
    }
    if (green)
      text =
        '那片绿叶旁边多了一片小的。两片叶子共用一根茎。' +
        (target && (target.hp < 1 || run.previousLead === target.id) ? text : '「你看，它也会调绿色了！」')
    return { title: '荆棘林里的回信', speaker: 'pet_daidaokui', text, options }
  },
}
const ladybug = 'pet_xingxiaopiao'
const pollen = 'starlight-pollen'
const starlight: RoadEvent = {
  id: 'starlight',
  timing: 'localMeeting',
  once: 'starlight',
  offer({ camp, content, region, current, chapter }) {
    if (camp || region !== 'bug' || !content.forSpecies(ladybug)) return
    const record = '后花园 · 星小瓢把掉队的同伴接回瓢群，叶间的光点拼成了一幅星图。'
    return {
      speaker: ladybug,
      title: '后花园的星斑',
      text: '星小瓢背上亮着三颗星斑。它在最后一朵花上打了个滚，第四颗还是暗的。远处的瓢群快飞出花园了。',
      options: [
        {
          key: 'pollen',
          label: '循着花粉授粉',
          detail:
            current.run.wildDoubles && chapter < 5
              ? '出口收取花蜜 · 可治疗队员、积攒怒气或引来野生精灵'
              : '出口收取花蜜 · 治疗一名队员或为下一战积攒怒气',
          apply: c => ({ ...c, run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), pollen] } }),
        },
        {
          key: 'escort',
          label: '托起叶片，送它追上瓢群',
          detail:
            (current.profile.discoveries?.some(n => n.species === ladybug && n.source === record)
              ? ''
              : '登记星小瓢异闻 · ') + '出口跟随星光，下一战首发速度 +1 级',
          apply: c => note(remember(c, ladybug, record), 'starlight-escort'),
        },
        pass,
      ],
    }
  },
}
const bloom: RoadEvent = {
  id: 'starlight-bloom',
  once: 'starlight-bloom',
  milestone: run =>
    breaks.slice(1).some(n => n === run.wins) &&
    (!!run.spentInvites?.includes(pollen) || !!knows(run, 'starlight-escort')),
  offer({ current, camp, content }) {
    const { run } = current
    const next = chapterFor(run.wins)
    if (!camp || run.path?.[next - 1] !== 'bug') return
    if (knows(run, 'starlight-escort')) {
      const options: EventOption[] = [
        {
          key: 'fly',
          label: '跟着它冲出花园',
          detail: '下一战首发速度 +1 级',
          apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
        },
      ]
      if (next < breaks.length - 1 && (run.scoutedUntil ?? 0) < breaks[next + 1])
        options.push({
          key: 'chart',
          label: '把瓢群排出的星图描下来',
          detail: '预览下一区各条航线的野生遭遇 · 放弃加速',
          apply: c => scout(c, next),
        })
      return {
        title: '第四颗星斑',
        speaker: ladybug,
        text: '一大片光点停在出口，中央恰好空了一小块。掉队的星小瓢飞进去，背上第四颗星斑亮了。整幅星图这才动起来。',
        options,
      }
    }
    if (!run.spentInvites?.includes(pollen)) return
    const sweet = content.rewards.findItem('nectar.sweet')
    return {
      title: '出口的花开了',
      speaker: ladybug,
      text: '你碰过的花一朵接一朵地开到了出口。星小瓢捧来一滴花蜜，金灿灿的，正好装满一只空瓶。',
      options: [
        ...run.team
          .filter(m => m.hp < 1)
          .map(m => ({
            key: m.id,
            label: m.name + ' · 分食花蜜',
            detail:
              m.hp === 0
                ? '复活至 50% 体力'
                : Math.ceil(m.hp * 100) + '% → ' + Math.ceil(Math.min(1, m.hp + 0.5) * 100) + '%',
            apply: (c: typeof current) => ({
              ...c,
              run: {
                ...c.run,
                team: c.run.team.map(t => (t.id === m.id ? { ...t, hp: Math.min(1, t.hp + 0.5) } : t)),
              },
            }),
          })),
        ...(!run.nextRage
          ? [
              {
                key: 'nectar',
                label: '把花蜜酿成出发前的甜饮',
                detail: '下一战初怒 +30 · 不再分食',
                apply: (c: typeof current) => ({ ...c, run: { ...c.run, nextRage: 30 as const } }),
              },
            ]
          : []),
        ...(sweet?.validTargets?.(current, content).includes('party')
          ? [
              {
                key: 'lure',
                label: '用香甜花蜜引来精灵',
                detail: sweet.detail,
                rewardId: sweet.id,
                apply: (c: Journey) => sweet.apply(c, 'party', content.rewards.benefits(c.run), content),
              },
            ]
          : []),
        pass,
      ],
    }
  },
}
export const fieldNoteEvents: readonly RoadEvent[] = [friendship, reunion, response, starlight, bloom]

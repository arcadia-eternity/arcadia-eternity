import { StatType, trainingLimits } from '@arcadia-eternity/const'
import type { Run } from '../run/state'
import type { EventOption, RoadEvent } from '../world/events'
import { knows, note, page, scout } from './series'
import { pass } from './expeditions'
import { remember } from './growthEvents'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'

const greenMark = 'friendship-green'
const friendship: RoadEvent = {
  id: 'friendship',
  once: 'friendship',
  offer({ camp, content, current, region }) {
    if (camp || region !== 'grass' || current.run.wins > 52 || !content.forSpecies('pet_daidaokui')) return
    function marks(stat: StatType.hp | StatType.spe): EventOption[] {
      const green = stat === StatType.spe
      return current.run.team
        .filter(m => effort(m, stat) > 0)
        .map(m => ({
          key: green ? 'green-' + m.id : m.id,
          label: m.name + (green ? ' · 画一片绿叶' : ' · 盖一枚红手印'),
          detail: '两战后收到回信 · ' + (green ? '速度' : '体力') + '学习力最多 +' + effort(m, stat),
          apply: c => {
            const marked = { ...c, run: { ...c.run, friendship: { at: c.run.wins + 2, member: m.id } } }
            return green ? note(marked, greenMark) : marked
          },
        }))
    }
    const options = marks(StatType.hp)
    const leaves = marks(StatType.spe)
    if (leaves.length)
      options.push(
        page(
          'mix',
          '把黄花粉和蓝花粉调在一起',
          '「绿的！跟我小时候躲过的那片叶子一样！」呆呆葵画了一片叶子，旁边空出半块树皮。「这里留给它。」',
          [...leaves, pass],
          '改画绿叶，两战后可得速度学习力',
        ),
      )
    if (!options.length) return
    return {
      speaker: 'pet_daidaokui',
      title: '不曾见面的友谊',
      text: '「小时候我怕走荆棘林，每走一趟，就在这里留个记号。有一天，旁边多了一个。」呆呆葵摊开三包花粉。「我还没见过它呢。今天换个颜色好不好？」',
      options: [...options, pass],
    }
  },
}

function effort(m: Run['team'][number], stat: StatType.hp | StatType.spe) {
  const capacity = trainingLimits.effortTotal - Object.values(m.evs).reduce((a, b) => a + b, 0)
  return Math.min(10, capacity, trainingLimits.effort - m.evs[stat])
}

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
  once: 'starlight',
  offer({ camp, content, region, current }) {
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
          detail: '出口收取花蜜 · 治疗一名队员或为下一战积攒怒气',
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
  offer({ current, camp }) {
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
        pass,
      ],
    }
  },
}
export const fieldNoteEvents: readonly RoadEvent[] = [friendship, response, starlight, bloom]

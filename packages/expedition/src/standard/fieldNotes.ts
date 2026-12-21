import { StatType, trainingLimits } from '@arcadia-eternity/const'
import type { Run } from '../run/state'
import type { EventOption, RoadEvent } from '../world/events'
import { pass } from './expeditions'
import { remember } from './growthEvents'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'

const friendship: RoadEvent = {
  id: 'friendship',
  once: 'friendship',
  offer({ camp, content, current, region }) {
    if (camp || region !== 'grass' || current.run.wins > 52 || !content.forSpecies('pet_daidaokui')) return
    const options = current.run.team
      .filter(m => effort(m) > 0)
      .map(m => ({
        key: m.id,
        label: m.name + ' · 留下记号',
        detail: '两战后收到回信，最多获得 10 点体力学习力',
        apply: (c: typeof current) => ({
          ...c,
          run: { ...c.run, friendship: { at: c.run.wins + 2, member: m.id } },
        }),
      }))
    if (!options.length) return
    return {
      speaker: 'pet_daidaokui',
      title: '不曾见面的友谊',
      text: '呆呆葵用花粉在树根上画下今天的记号。隔着一排荆棘，有谁也画了一个。',
      options: [...options, pass],
    }
  },
}

function effort(m: Run['team'][number]) {
  const capacity = trainingLimits.effortTotal - Object.values(m.evs).reduce((a, b) => a + b, 0)
  return Math.min(10, capacity, trainingLimits.effort - m.evs[StatType.hp])
}

const answered = (run: Run) => !!run.friendship && run.wins >= run.friendship.at
const response: RoadEvent = {
  id: 'friendship-response',
  milestone: answered,
  offer({ current }) {
    const { run } = current
    if (!answered(run)) return
    const target = run.team.find(m => m.id === run.friendship?.member)
    const amount = target ? effort(target) : 0
    const options: EventOption[] = [
      {
        key: 'read',
        label: '收起回信',
        detail: amount > 0 ? target!.name + ' · 体力学习力 +' + amount : undefined,
        apply: c => ({
          ...c,
          run: {
            ...c.run,
            friendship: undefined,
            team: c.run.team.map(m =>
              m.id === target?.id && amount > 0
                ? { ...m, evs: { ...m.evs, [StatType.hp]: m.evs[StatType.hp] + amount } }
                : m,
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
    const note = '后花园 · 星小瓢把掉队的同伴接回瓢群，叶间的光点拼成了一幅星图。'
    return {
      speaker: ladybug,
      title: '后花园的星斑',
      text: '花粉落在叶尖，排成一条金线。另一头有个光点，一闪一闪，却没有跟上瓢群。',
      options: [
        {
          key: 'pollen',
          label: '循着花粉授粉',
          detail: '出花园时可为一名伤员恢复一半最大体力',
          apply: c => ({ ...c, run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), pollen] } }),
        },
        ...(!current.profile.discoveries?.some(n => n.species === ladybug && n.source === note)
          ? [{ key: 'escort', label: '送掉队的小瓢回去', apply: (c: typeof current) => remember(c, ladybug, note) }]
          : []),
        pass,
      ],
    }
  },
}
const bloom: RoadEvent = {
  id: 'starlight-bloom',
  once: 'starlight-bloom',
  milestone: run => breaks.slice(1).some(n => n === run.wins) && !!run.spentInvites?.includes(pollen),
  offer({ current, camp }) {
    const { run } = current
    if (!camp || !run.spentInvites?.includes(pollen) || run.path?.[chapterFor(run.wins) - 1] !== 'bug') return
    return {
      title: '出口的花开了',
      speaker: ladybug,
      text: '最后一朵花在出口绽开。星小瓢推来一片盛着花蜜的叶子。',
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
        pass,
      ],
    }
  },
}
export const fieldNoteEvents: readonly RoadEvent[] = [friendship, response, starlight, bloom]

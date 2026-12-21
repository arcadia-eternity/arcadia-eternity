import { ELEMENT_MAP } from '@arcadia-eternity/const'
import { openingMember, type Journey } from '../run/state'
import type { EventContext, EventOption, Stage } from '../world/events'
import { accept, pass, storySlots } from './expeditions'
import { page, scout } from './series'

export function guestPrize(c: Journey): Journey {
  const key = c.run.contract?.choice
  if (key !== 'wager' && (!c.run.previousLead || key !== 'lead-' + c.run.previousLead)) return c
  const { profile } = c
  return { ...c, profile: { ...profile, tickets: { ...profile.tickets, regular: profile.tickets.regular + 1 } } }
}

export function duelChoices(ctx: EventContext, options: EventOption[]): EventOption[] {
  const {
    current: { run },
    content,
    world,
  } = ctx
  const [duel, rival] = options
  const stage = duel.contract!.stages[0]
  const lead = openingMember(run)
  if (!lead) return [...options, pass]
  const healthy = run.team.filter(m => m.hp > 0)
  const spare = healthy.find(m => m.id !== lead.id)
  const direct = [...options, pass]
  function wager(label: string, rule: string, objective?: Stage['objective'], foe?: string) {
    return accept('wager', label, {
      ...stage,
      objective,
      roster: foe ? [foe] : stage.roster,
      detail: rule + ' · ' + stage.detail + '及普通扭蛋券 ×1',
    })
  }
  function named(member: NonNullable<typeof lead>, label: string): EventOption[] {
    return [
      duel,
      {
        ...duel,
        key: 'lead-' + member.id,
        label: label + member.name + '首发',
        detail: stage.detail + ' · 指定首发取胜额外获普通扭蛋券 ×1',
        apply: c => ({ ...c, run: { ...c.run, lead: member.id } }),
      },
      pass,
    ]
  }
  switch (duel.key) {
    case 'pet_naipu':
      return [
        duel,
        accept('guard', '替耐普图隆守住结界', {
          ...stage,
          roster: ['pet_haikui', 'pet_haixiaokui'],
          objective: { kind: 'retreat', turns: 3 },
          detail: '拦住海葵和海小葵 3 回合或击败它们 · 招募' + world.name(duel.key),
        }),
        pass,
      ]
    case 'pet_haixiaokui':
      return [
        duel,
        page(
          'sign',
          '先扶住药铺的招牌',
          '招牌背后塞满了花粉。药铺老板捂住鼻子，指了指另一头的风车。「风一转，它又得打喷嚏了！」',
          [
            {
              ...duel,
              label: '趁风停追上海葵',
              detail: stage.detail + ' · 本战首发速度 +1 级',
              apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
            },
            {
              key: 'roofs',
              label: '登上屋顶找花粉的来路',
              detail: '侦察本区剩余野生遭遇 · 放弃招募',
              apply: c => scout(c, ctx.chapter),
            },
          ],
          '查找喷嚏的起因',
        ),
        pass,
      ]
    case 'pet_salan':
      return [duel, wager('等刚铎回来，再比一场', '改战萨兰古尔', undefined, 'pet_salanguer'), pass]
    case 'pet_fenfen': {
      const protect = [...healthy].sort((a, b) => a.hp - b.hp || a.level - b.level)[0]
      if (!spare) return direct
      return [
        duel,
        wager('护送' + protect.name + '通过空港', protect.name + '倒下即战败', { kind: 'protect', member: protect.id }),
        pass,
      ]
    }
    case 'pet_sasa': {
      const elements = [...new Set(healthy.flatMap(m => m.skills.map(id => content.index.getSkill(id).element)))].slice(
        0,
        2,
      )
      if (elements.length < 2) return direct
      const types = elements.map(e => ELEMENT_MAP[e]?.name ?? e).join('、')
      return [
        duel,
        wager('演示双属性配合', '须用出' + types + '两系招式，缺一则无招募和券', { kind: 'elements', elements }),
        pass,
      ]
    }
    case 'pet_qiuding':
    case 'pet_kala': {
      const [, later] = storySlots(ctx)
      if (later === undefined) return direct
      const legs = options.map((first, i) => {
        const second = options[1 - i]
        return accept('double-' + i, '先战' + world.name(first.key), first.contract!.stages[0], {
          ...second.contract!.stages[0],
          at: later,
          optional: true,
          detail: '第 ' + (later + 1) + ' 战再迎战' + world.name(second.key) + ' · ' + second.detail,
        })
      })
      return [
        duel,
        rival,
        page(
          'double',
          '签下两场比赛',
          '裁判把两张名牌递过来。「先挑对手。第二场开赛前，我会再问你一次。」',
          [...legs, pass],
          '两次招募机会 · 第二场可谢绝',
        ),
        pass,
      ]
    }
    case 'pet_yinji':
      if (run.nextRageCost) return direct
      return [
        duel,
        { ...wager('让因吉先起跑', '本战初怒 −15'), apply: c => ({ ...c, run: { ...c.run, nextRageCost: 15 } }) },
        pass,
      ]
    case 'pet_mika': {
      const prior = healthy.find(m => m.id === run.previousLead)
      return prior && prior.id !== lead.id ? named(prior, '回到上一战，让') : direct
    }
    case 'pet_kaise':
      return [duel, wager('趁熔岩封路前夺下火神奖章', '5 回合内取胜，超时战败', { kind: 'limit', turns: 5 }), pass]
    case 'pet_xiongji':
      return [duel, wager('挑战两回合击倒纪录', '2 回合内取胜，超时战败', { kind: 'limit', turns: 2 }), pass]
    case 'pet_masha': {
      const races = options.map((race): EventOption => {
        const rivalStage = race.contract!.stages[0]
        switch (race.key) {
          case 'pet_lanbo':
            return {
              ...race,
              label: '电光起跑 · 兰博',
              detail: '本战初怒 +30（不叠加） · ' + race.detail,
              apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
            }
          case 'pet_shajie':
            return accept(race.key, '守住沙圈 · 沙捷', {
              ...rivalStage,
              objective: { kind: 'retreat', turns: 4 },
              detail: '撑过 4 回合或取胜即可招募沙捷',
            })
          case 'pet_lafa':
            return accept(race.key, '追风竞速 · 拉法', {
              ...rivalStage,
              objective: { kind: 'limit', turns: 6 },
              detail: '6 回合内取胜招募拉法，超时战败',
            })
          default:
            return { ...race, label: '水上自由赛 · 玛莎' }
        }
      })
      return [...races, pass]
    }
    case 'pet_safu':
      return [
        duel,
        page(
          'rules',
          '翻到请柬背面',
          '「红印趁钟声未停取胜。黑印只管守住门口，钟响就算过关。」',
          [
            wager('按下红印', '4 回合内取胜，超时战败', { kind: 'limit', turns: 4 }),
            accept('black', '按下黑印', {
              ...stage,
              roster: [duel.key, duel.key],
              objective: { kind: 'retreat', turns: 4 },
              detail: '面对两只' + world.name(duel.key) + '，撑过 4 回合或取胜即可招募',
            }),
            pass,
          ],
          '选择限时战或守门战',
        ),
        pass,
      ]
    case 'pet_pade':
      return spare ? named(spare, '派') : direct
    case 'pet_ailisi':
      return spare
        ? [
            duel,
            wager('押上' + lead.name + '的名牌', lead.name + '倒下即战败，可换人', {
              kind: 'protect',
              member: lead.id,
            }),
            pass,
          ]
        : direct
    default:
      return direct
  }
}

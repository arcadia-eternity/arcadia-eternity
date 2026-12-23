import { Element } from '@arcadia-eternity/const'
import { addCapsules, capsuleSupply } from '../run/capture'
import { moveMember, type Run } from '../run/state'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import { chapterFor } from '../world/schedule'
import { breaks } from '../world/registry'
import { pass } from './expeditions'
import { note, page, scout } from './series'

export function guestAlternatives(ctx: EventContext) {
  const { run } = ctx.current
  const wounded = run.team.filter(m => m.hp < 1).sort((a, b) => a.hp - b.hp)[0]
  function tend(key: string, label: string): EventOption {
    return {
      key,
      label,
      detail: wounded.name + (wounded.hp ? ' · 恢复 50% 体力' : ' · 复活至 50% 体力') + ' · 放弃同行',
      apply: c => ({
        ...c,
        run: { ...c.run, team: c.run.team.map(m => (m.id === wounded.id ? { ...m, hp: Math.min(1, m.hp + 0.5) } : m)) },
      }),
    }
  }
  function follow(key: string, label: string): EventOption {
    return { key, label, detail: '侦察本区剩余野生遭遇 · 放弃同行', apply: c => scout(c, ctx.chapter) }
  }
  return { wounded, tend, follow }
}

export function giftChoices(ctx: EventContext, options: EventOption[]): EventOption[] | undefined {
  const { current, content } = ctx
  const { run } = current
  const [guest] = options
  const branch = (...extra: EventOption[]) => [...options, ...extra, pass]
  const { tend, follow, wounded } = guestAlternatives(ctx)
  if (guest.key === 'pet_xiaoyuetu') {
    const light = run.team.find(
      m => m.hp > 0 && m.skills.some(id => content.index.getSkill(id).element === Element.Light),
    )
    const glow = light
      ? [
          {
            ...guest,
            key: 'light',
            label: '借' + light.name + '的光点亮容器',
            detail: guest.detail + ' · 天亮前侦察本区',
            apply: (c: typeof current) => scout(guest.apply(c), ctx.chapter),
          },
        ]
      : []
    return branch(
      ...glow,
      page(
        'dawn',
        '问月月怕不怕',
        '月月摇摇头。「我还没见过太阳底下的晓晓呢。明早来这儿找我们，好吗？」晓晓把去沼泽的路画在你手心。',
        [{ ...guest, label: '去敲沼泽里的荧光树' }, follow('map', '照着手心的地图探路')],
        '听月月的决定，再选是否采光',
      ),
    )
  }
  if (guest.key === 'pet_bajiaohou') {
    return branch(
      page(
        'promise',
        '把香蕉剥开，一人一半',
        '「我又发脾气，你也不会走？」它盯着你把另一半吃完，往沙袋旁让了半步。「那你陪我练。练到我不生气为止。」',
        [
          {
            ...guest,
            label: '陪它打沙袋',
            detail: guest.detail + ' · 下一战初怒 +30（不叠加）',
            apply: c => {
              const next = guest.apply(c)
              return { ...next, run: { ...next.run, nextRage: 30 } }
            },
          },
          {
            ...guest,
            key: 'laps',
            label: '陪它绕训练场跑圈',
            detail: guest.detail + ' · 下一战首发速度 +1 级',
            apply: c => {
              const next = guest.apply(c)
              return { ...next, run: { ...next.run, tailwind: true } }
            },
          },
        ],
        '一起训练后同行 · 选初怒或速度',
      ),
    )
  }
  if (guest.key === 'pet_nana')
    return branch({
      key: 'pearls',
      label: '把珍珠分给散场的宾客',
      detail: '获赠普通扭蛋券 ×1 · 放弃招募',
      apply: c => ({
        ...c,
        profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
      }),
    })
  if (guest.key === 'pet_gulu' && wounded) return branch(tend('scarf', '把围巾留给受伤的队员'))
  if (guest.key === 'pet_zhanmu') return branch(follow('tracks', '登上沁灵兽雕像搜寻足迹'))
  if (guest.key === 'pet_dayanzai') {
    return [{ ...guest, label: '循长声扒开草堆' }, { ...options[1], label: '循短声爬上横梁' }, pass]
  }
  if (guest.key === 'pet_yuemi' && ctx.chapter < breaks.length - 2) {
    return [
      ...options.map((first, i) => {
        const runner = options[1 - i]
        return {
          ...first,
          detail:
            first.detail +
            ' · 下一区收到' +
            ctx.world.name(runner.key) +
            '的信和' +
            (i === 0 ? '下一战首发速度 +1 级' : '普通扭蛋券 ×1'),
          apply: (c: typeof current) => note(first.apply(c), 'relay/' + (ctx.chapter + 1) + '/' + runner.key),
        }
      }),
      pass,
    ]
  }
  if (guest.key === 'pet_xiaoxiang') {
    const pay: EventOption[] = [
      {
        key: 'pay',
        label: '补好收银台的价签',
        detail: '获得 300 赛尔豆 · 放弃招募',
        apply: c => ({ ...c, run: { ...c.run, coins: c.run.coins + 300 } }),
      },
    ]
    if (run.capsules.great < 99)
      pay.push({
        key: 'supply',
        label: '补好胶囊柜的价签',
        detail: '中级精灵胶囊 ×' + Math.min(99 - run.capsules.great, capsuleSupply.great.amount) + ' · 放弃招募',
        apply: c => addCapsules(c, 'great'),
      })
    return [{ ...guest, label: '请小橡同行，慢慢补齐价签' }, ...pay, pass]
  }
  if (guest.key === 'pet_bogu') {
    return [
      ...options.map((first, i) => ({
        ...first,
        label: i === 0 ? '帮卜古摘下高枝的果子' : '帮兰吉收好地上的落果',
        detail: first.detail + (i === 0 ? ' · 下一战首发速度 +1 级' : ' · 下一战初怒 +30（不叠加）'),
        apply: (c: typeof current) => {
          const next = first.apply(c)
          return {
            ...next,
            run: i === 0 ? { ...next.run, tailwind: true as const } : { ...next.run, nextRage: 30 as const },
          }
        },
      })),
      pass,
    ]
  }
  if (guest.key === 'pet_biqiu') return branch(follow('mail', '陪比丘跑完投递路线，送它回营'))
  if (guest.key === 'pet_yingfei' || guest.key === 'pet_huayan') {
    const school = guest.key === 'pet_yingfei'
    const mentors = run.team
      .filter(m => m.hp > 0)
      .map((m): EventOption => ({
        ...guest,
        key: m.id,
        label: m.name + (school ? '带新生报到' : '点燃最后一束烟火'),
        detail:
          guest.detail +
          ' · ' +
          m.name +
          '改为首发 · ' +
          (school ? '下一战首发速度 +1 级' : '下一战初怒 +30（不叠加）'),
        apply(c) {
          const next = guest.apply(c)
          return {
            ...next,
            run: {
              ...moveMember(next.run, m.id),
              ...(school ? { tailwind: true as const } : { nextRage: 30 as const }),
            },
          }
        },
      }))
    if (mentors.length)
      return branch(
        page(
          'mentor',
          school ? '让老队员带路' : '请一位队员点火',
          school
            ? '英菲叼起名册，在第一行留了个空。「明天我跟谁晨跑？」'
            : '花焰把火种递过来。「明天领队的，今晚站到最前排！」',
          [...mentors, guest],
          school ? '指定首发，下一战速度 +1 级' : '指定首发，下一战初怒 +30',
        ),
      )
  }
  if (guest.key === 'pet_leike' && run.wins + 3 < breaks[ctx.chapter + 1] && run.team.length > 1) {
    const target = run.team.find(m => m.id !== run.lead && m.hp > 0)
    if (target)
      return branch({
        ...guest,
        key: 'wish',
        label: '写下「下一战让' + target.name + '带队」',
        detail: guest.detail + ' · 下场由它首发并取胜，收到普通扭蛋券 ×1',
        apply: c => note(guest.apply(c), 'wish/' + (run.wins + 2) + '/' + target.id),
      })
  }
}

function pendingReply(run: Run) {
  const wish = 'wish/' + run.wins + '/' + run.previousLead
  if (!run.seenEvents?.includes('reply/wish') && run.storyFlags?.includes(wish)) return wish
  if (!run.seenEvents?.includes('reply/relay'))
    return run.storyFlags?.find(flag => flag.startsWith('relay/' + chapterFor(run.wins) + '/'))
}

export const guestReply: RoadEvent = {
  id: 'guest-reply',
  repeatable: true,
  milestone: run => !!pendingReply(run),
  offer({ current: { run }, camp }) {
    if (camp) return
    const marker = pendingReply(run)
    if (!marker) return
    const [kind, , who] = marker.split('/')
    const wish = kind === 'wish'
    const wind = who === 'pet_semi'
    return {
      seenKey: 'reply/' + kind,
      title: wish ? '许愿台的回信' : '跑得更快的那封信',
      speaker: wish ? 'pet_leike' : who,
      text: wish
        ? '心愿卡上添了一枚小爪印。「我看见啦！它真的走在最前面！」'
        : wind
          ? '瑟咪早在路牌上系好了缎带。「我先到！你们跟着风跑，追得上我吗？」'
          : '约咪躺在信箱上喘气。信封里露出半截扭蛋券。「我跑赢了！奖品分你一半！」',
      options: [
        wind
          ? {
              key: 'wind',
              label: '解下缎带',
              detail: '下一战首发速度 +1 级',
              apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
            }
          : {
              key: 'ticket',
              label: '收好回信',
              detail: '普通扭蛋券 ×1',
              apply: c => ({
                ...c,
                profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
              }),
            },
      ],
    }
  },
}

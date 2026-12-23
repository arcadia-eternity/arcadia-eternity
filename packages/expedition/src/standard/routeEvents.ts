import type { EventContext, EventOption, RoadEvent } from '../world/events'
import { exits, schedule } from '../world/schedule'
import { breaks } from '../world/registry'
import { join, remember } from './growthEvents'
import { knows, note, page, scout } from './series'
import { pass } from './expeditions'

function canTravel({ camp, current: { run }, region, chapter, world }: EventContext, target: string) {
  return (
    !camp &&
    region === 'water' &&
    chapter < 3 &&
    !run.routeErrand &&
    exits(world, run.seed, run.path!, true).includes(target)
  )
}

const iceMail: RoadEvent = {
  id: 'ice-mail',
  timing: 'growth',
  once: 'ice-mail',
  rare: true,
  offer(ctx) {
    if (!canTravel(ctx, 'ice')) return
    const {
      current: { run },
      world,
      chapter,
    } = ctx
    const at = breaks[chapter + 1]
    const level = schedule(world, { ...run, wins: at }, [...run.path!, 'ice'])[0].level
    const rescue: EventOption = {
      key: 'rescue',
      label: '收好信和热源',
      detail: '下次可去冰沁 · 首战 Lv.' + level + ' · 抵达后可把热源交给向导或伤员',
      apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'ice', chapter: c.run.path!.length } } }),
    }
    const warm: EventOption[] = run.team
      .filter(m => m.hp < 1)
      .map(m => ({
        key: 'warm-' + m.id,
        label: '现在把热源交给' + m.name,
        detail: (m.hp ? '恢复 50% 体力' : '复活至 50% 体力') + ' · 保留冰沁航线，抵达后无热源',
        apply: c => {
          const next = note(rescue.apply(c), 'ice-heat-spent')
          return {
            ...next,
            run: {
              ...next.run,
              team: next.run.team.map(t => (t.id === m.id ? { ...t, hp: Math.min(1, t.hp + 0.5) } : t)),
            },
          }
        },
      }))
    return {
      title: '冰封的求援信',
      text: '「谁抢了我的鱼！」多罗捞起一只空鱼篓。篓底冻着一封信，冰沁的航线还在，字却被海水泡没了。信封里有一枚温热的石头。',
      options: [
        rescue,
        ...(warm.length
          ? [
              page(
                'pearl',
                '请洛水撒上夜明珠粉',
                '「目……之……魂……冰封……」字迹一闪就消失了。洛水把石头塞回你手里。「这点热气只够救一个人。等到了北方，就没现在这么暖了。」',
                [...warm, rescue, pass],
                '显出求援信的字迹，可立即用热源救治一名队员',
              ),
            ]
          : []),
        pass,
      ],
    }
  },
}

const iceArrival: RoadEvent = {
  id: 'ice-mail-arrival',
  once: 'ice-mail-arrival',
  milestone: run =>
    !knows(run, 'ice-heat-spent') && run.routeErrand?.kind === 'ice' && run.wins >= breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.camp ||
      knows(run, 'ice-heat-spent') ||
      run.routeErrand?.kind !== 'ice' ||
      run.wins !== breaks[run.routeErrand.chapter] + 1
    )
      return
    const rescue: EventOption[] = []
    if (ctx.region === 'ice')
      rescue.push({
        key: 'guide',
        label: '把热源递给冻僵的向导',
        detail: '向导带路，侦察本区 · 遇到冰封神殿时帮忙破冰',
        apply: c => note(scout(c, ctx.chapter), 'ice-guide'),
      })
    return {
      title: '冰沁的求援信',
      text:
        ctx.region === 'ice'
          ? '冰沁氏族守住了入口。送信的向导还攥着信标，手指冻得掰不开。信封里只剩一枚热源。'
          : '信标的光消失在另一条航线上。拆开信封，夹层里还有一枚发热的石头。',
      options: [
        ...rescue,
        ...run.team
          .filter(m => m.hp < 1)
          .map(m => ({
            key: m.id,
            label: m.name + ' · 接过热源',
            detail: m.hp === 0 ? '复活至 25% 体力' : '恢复 25% 体力',
            apply: (c: typeof ctx.current) => ({
              ...c,
              run: {
                ...c.run,
                team: c.run.team.map(t => (t.id === m.id ? { ...t, hp: Math.min(1, t.hp + 0.25) } : t)),
              },
            }),
          })),
        pass,
      ],
    }
  },
}

const origin = '草目 · 阿宝的旅行计划'
const traveller: RoadEvent = {
  id: 'traveller',
  timing: 'growth',
  once: 'traveller',
  rare: true,
  offer(ctx) {
    if (!canTravel(ctx, 'grass') || !ctx.content.forSpecies('pet_abao')) return
    const travel: EventOption = {
      key: 'travel',
      label: '答应带阿宝去草目',
      detail: '下次选区可去草目 · 到访后可邀请阿宝同行',
      apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'traveller', chapter: c.run.path!.length } } }),
    }
    return {
      title: '阿宝的旅行计划',
      speaker: 'pet_abao',
      text: '阿宝把湿透的图纸摊在船头。「去水仙溪口还来得及吗？挂件就差一块能刻字的石片了。」纸背隐约透出一条虚线。',
      options: [
        travel,
        page(
          'chart',
          '翻过图纸，看看虚线',
          '「那是我沿河滩找石片走过的路。小脚印是我画的，这一路我可认得不少精灵！」阿宝把铅笔递给你。',
          [
            {
              key: 'copy',
              label: '抄下足迹，送阿宝去码头',
              detail: '侦察本区剩余野生遭遇 · 不约定同行',
              apply: c => scout(c, ctx.chapter),
            },
            travel,
          ],
          '查看阿宝的河滩记录',
        ),
        pass,
      ],
    }
  },
}

const travellerArrival: RoadEvent = {
  id: 'traveller-arrival',
  once: 'traveller-arrival',
  recruits: [{ species: 'pet_abao', source: origin }],
  milestone: run => run.routeErrand?.kind === 'traveller' && run.wins >= breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const {
      current: { run },
      content,
    } = ctx
    if (
      ctx.camp ||
      run.routeErrand?.kind !== 'traveller' ||
      run.wins !== breaks[run.routeErrand.chapter] + 1 ||
      !content.forSpecies('pet_abao')
    )
      return
    const reached = ctx.region === 'grass'
    const proceeds = reached ? 300 : 150
    const souvenir = '水仙溪口 · 阿宝亲手做的挂件'
    const sale: EventOption = {
      key: 'sell',
      label: reached ? '把两枚挂件都卖给巴尔卡' : '平分样品的货款',
      detail: '分得 ' + proceeds + ' 赛尔豆 · 阿宝独自旅行',
      apply: c => ({ ...c, run: { ...c.run, coins: c.run.coins + proceeds } }),
    }
    if (!reached)
      return {
        title: '阿宝的下一站',
        speaker: 'pet_abao',
        text: '「没去成水仙溪口也没关系，我搭下一班船。」银月兔兔一眼就相中了阿宝的样品。阿宝数了数货款。「正好够咱俩搭快船到下个码头！」',
        options: [
          sale,
          run.tailwind
            ? { ...pass, label: '把货款都留给阿宝' }
            : {
                key: 'ferry',
                label: '用货款买两张快船票',
                detail: '送阿宝一程 · 下一战首发速度 +1 级',
                apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
              },
        ],
      }
    const guest = join(ctx, 'pet_abao', origin, 'join', '邀请阿宝同行')
    const invite: EventOption = { ...guest, apply: c => remember(guest.apply(c), 'pet_abao', origin) }
    const gift: EventOption = {
      key: 'gift',
      label: '收下挂件',
      detail: '记入阿宝的异闻',
      apply: c => remember(c, 'pet_abao', souvenir),
    }
    return {
      title: '挂件做好了',
      speaker: 'pet_abao',
      text: '阿宝照着哈瑞的图纸磨好两块矿石。「一块送你，一块卖了攒路费。」巴尔卡第三次从摊前走过，眼睛还没离开那两枚挂件。',
      options: [
        invite,
        gift,
        page(
          'peddle',
          '请巴尔卡试戴',
          '「这东西挂在我身上……不奇怪吗？」巴尔卡对着水面照了半天。「好吧，两个我都要。」阿宝悄悄问你：「那你那一枚呢？」',
          [sale, gift, invite],
          '可卖掉两枚挂件，分得 300 赛尔豆',
        ),
      ],
    }
  },
}

export const routeEvents: readonly RoadEvent[] = [iceMail, iceArrival, traveller, travellerArrival]

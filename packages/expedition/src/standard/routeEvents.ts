import type { EventContext, EventOption, RoadEvent } from '../world/events'
import { exits, schedule } from '../world/schedule'
import { breaks } from '../world/registry'
import { join, remember } from './growthEvents'
import { note, page, scout } from './series'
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
    return {
      title: '冰封的求援信',
      text: '残骸通道里飘来一封结着冰霜的求援信。冰沁氏族正遭到突袭，来信标出了一条航线。',
      options: [
        {
          key: 'rescue',
          label: '留下冰沁航线',
          detail: '下次选区可前往冰沁 · 首战 Lv.' + level,
          apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'ice', chapter: c.run.path!.length } } }),
        },
        pass,
      ],
    }
  },
}

const iceArrival: RoadEvent = {
  id: 'ice-mail-arrival',
  once: 'ice-mail-arrival',
  milestone: run => run.routeErrand?.kind === 'ice' && run.wins >= breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const { run } = ctx.current
    if (ctx.camp || run.routeErrand?.kind !== 'ice' || run.wins !== breaks[run.routeErrand.chapter] + 1) return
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
    if (ctx.region !== 'grass')
      return {
        title: '阿宝的下一站',
        speaker: 'pet_abao',
        text: '阿宝把图纸收进包里，决定搭下一班船去水仙溪口。',
        options: [pass],
      }
    const guest = join(ctx, 'pet_abao', origin, 'join', '邀请阿宝同行')
    return {
      title: '挂件做好了',
      speaker: 'pet_abao',
      text: '阿宝把磨好的石片穿上线。他把挂件递过来，又指了指你的队伍。',
      options: [
        { ...guest, apply: c => remember(guest.apply(c), 'pet_abao', origin) },
        {
          key: 'gift',
          label: '收下挂件',
          detail: '记入阿宝的异闻',
          apply: c => remember(c, 'pet_abao', '水仙溪口 · 阿宝亲手做的挂件'),
        },
      ],
    }
  },
}

export const routeEvents: readonly RoadEvent[] = [iceMail, iceArrival, traveller, travellerArrival]

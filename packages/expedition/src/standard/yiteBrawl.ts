import { competitive } from './challengePolicies'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { individualValueSpread } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createMember, identity } from '../run/party'
import { encounter } from '../run/state'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import { loadout } from '../world/roster'
import { yiteStones } from './chips'
import { join } from './growthEvents'
import { page } from './series'
import { winYiteBrawl } from './yiteBrawlTrial'

const id = 'yite-brawl'
const title = '伊特大乱斗'
const speaker = 'pet_zhanyite'
const origin = '伊特大乱斗 · 伊特奖章'
const roster = (content: ExpeditionContent) => [...yiteStones.keys()].filter(id => content.forSpecies(id))

function prizes(ctx: EventContext): EventOption[] {
  const {
    content,
    current: { run },
  } = ctx
  const chips: EventOption[] = []
  for (const item of content.rewards.items) {
    const species = item.id.slice('chip.'.length)
    if (item.category !== 'chip' || !yiteStones.has(species)) continue
    for (const member of item.targets(run)) {
      chips.push({
        key: item.id + '/' + member,
        label: item.title ?? content.world!.name(species),
        chip: { member, species },
        rewardId: item.id,
        apply: c => item.apply(c, member, content.rewards.benefits(c.run), content),
      })
    }
  }
  const adopt = join(ctx, 'pet_yite', origin, 'adopt', '领养伊特')
  const tickets: EventOption = {
    key: 'tickets',
    label: '普通扭蛋券 ×3',
    apply: c => ({
      ...c,
      profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 3 } },
    }),
  }
  const chip: EventOption = chips.length
    ? page(
        'chips',
        '自选进化芯片',
        '「先挑一只伊特，芯片装上去可就进化啦！」',
        [...chips, adopt, tickets],
        '立即进化一只伊特',
      )
    : {
        key: 'chips',
        label: '自选进化芯片',
        disabled: true,
        detail: run.team.some(m => m.species === 'pet_yite') ? '伊特等级不足' : '队里没有未进化的伊特',
        apply: c => c,
      }
  return [adopt, chip, tickets]
}

export const yiteBrawl: RoadEvent = {
  id,
  group: 'challenge',
  timing: 'growth',
  recruits: [{ species: 'pet_yite', source: origin }],
  friendly: {
    policy: competitive.policy,
    choice: 'play',
    onVictory: winYiteBrawl,
    build(content, run) {
      const seed = identity(run.seed, id, run.wins)
      const level = 60
      const fighters = new GameRng(seed)
        .shuffle(roster(content))
        .slice(0, 6)
        .map(species =>
          createMember(content, identity(seed, species), {
            species,
            name: content.world!.name(species),
            level,
            nature: 'Hardy',
            ivs: individualValueSpread(31),
            skills: loadout(content.index, species, level),
          }),
        )
      return encounter.parse({
        id: title,
        region: run.path!.at(-1),
        location: '沙爪氏族主城',
        kind: 'trainer',
        loaners: fighters.slice(0, 3),
        enemies: fighters.slice(3),
      })
    },
  },
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.camp ||
      !ctx.openSlots.includes(run.wins) ||
      !ctx.content.forSpecies('pet_yite') ||
      !ctx.content.forSpecies(speaker) ||
      roster(ctx.content).length < 6
    )
      return
    const result = run.visit?.id === id && run.visit.wins === run.wins ? run.visit.result : undefined
    if (result === 'won')
      return {
        title,
        speaker,
        text:
          run.unlock?.skill === 'skill_yitedaluandou'
            ? '战伊特把第五枚伊特奖章按进你手里。「五胜啦！这招『伊特大乱斗』，现在就教给你！」'
            : '战伊特把一枚伊特奖章按进你手里。「好身手！下回再来，记得把这招教给我。趁电伊特还没收摊，快去挑奖品！」',
        options: prizes(ctx),
      }
    if (result === 'lost')
      return {
        title,
        speaker,
        text: '「输给伊特家族，没什么好丢人的！」战伊特拍了拍你的肩膀。\n你借来的伊特小声嘀咕：「赢的输的，哪边不是你家啊？」',
        options: [{ key: 'leave', label: '归还选手，继续赶路', apply: c => c }],
      }
    return {
      title,
      speaker,
      cast: [speaker, 'pet_dianyite'],
      text: '「小赛尔！本大爷是伊特家族的老大，今天的大乱斗就缺你一个！」\n你指了指告示上的『只限伊特参赛』。战伊特一把拎起正在收报名表的电伊特。\n「好办！两边各抽三只！」\n「等等！我是裁判啊！」',
      options: [
        {
          key: 'play',
          label: '抽签上场！',
          detail: '随机伊特 Lv.60 · 3 对 3',
          apply: c => c,
        },
        { key: 'pass', label: '我就看看', apply: c => c },
      ],
    }
  },
}

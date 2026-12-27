import { encounter, escortLineup } from '../run/state'
import type { RoadEvent } from '../world/events'
import { encounterFor } from '../world/roster'
import { schedule } from '../world/schedule'
import { join } from './growthEvents'

const id = 'lantern-watch'
const title = '最后一盏灯'
const speaker = 'pet_yingguangdie'
const rival = 'pet_xiaoxiaoemo'
const origin = title + ' · 守住路灯'

export const lanternWatch: RoadEvent = {
  id,
  group: 'challenge',
  timing: 'adventure',
  recruits: [{ species: speaker, source: origin }],
  friendly: {
    lineup: escortLineup,
    choice: 'fight',
    build(content, run) {
      const { region, location, level } = schedule(content.world!, run, run.path!)[0]
      const fight = encounterFor(content, run, {
        id: title,
        kind: 'trainer',
        region,
        location,
        level,
        roster: [rival, rival],
      })
      // Match the gift's seed, keeping its identity and traits even when the route
      // scales its battle level above or below the party's recruitment level.
      const [ally] = encounterFor(content, run, {
        id: title,
        kind: 'wild',
        region,
        location: title,
        level,
        roster: [speaker],
      }).enemies
      return encounter.parse({ ...fight, ally })
    },
  },
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.camp ||
      !ctx.openSlots.includes(run.wins) ||
      !ctx.content.forSpecies(speaker) ||
      !ctx.content.forSpecies(rival)
    )
      return
    const { location, level } = schedule(ctx.world, run, run.path!)[0]
    if (run.visit?.id === id && run.visit.wins === run.wins && run.visit.result === 'won')
      return {
        title,
        location,
        speaker,
        text: '远处亮起两点微光，一前一后，平安拐过了弯。荧光蝶这才从灯罩里钻出来，落在你的肩上。\n「轮到你啦。你要往哪儿走？」',
        options: [
          join(ctx, speaker, origin, 'join', '一起走吧', title),
          { key: 'leave', label: '挥手道别', apply: c => c },
        ],
      }
    const full = run.team.filter(m => m.hp > 0).length > escortLineup.limit
    return {
      title,
      location,
      speaker,
      text: '两只小小恶魔一路吹灭路灯。到了最后一盏，腮帮子都吹酸了，灯还亮着。凑近一看，灯罩里有只荧光蝶，正拼命扇着翅膀。\n「还有两个小家伙没跟上。能帮我挡一会儿吗？」',
      options: [
        {
          key: 'fight',
          label: '和荧光蝶并肩作战',
          detail:
            '双打 Lv.' +
            level +
            (full ? ' · 己方前 ' + escortLineup.limit + ' 只参战' : '') +
            ' · 荧光蝶自主行动，不可换下。获胜可招募，它倒下则跳过事件。战后体力不变',
          apply: c => c,
        },
        { key: 'pass', label: '绕路离开', apply: c => c },
      ],
    }
  },
}

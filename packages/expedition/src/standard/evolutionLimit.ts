import type { Member } from '../run/member'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import { page } from './series'

function greeting({ content }: EventContext, m: Member) {
  if (content.forSpecies(m.species)?.starter === 'pet_yite')
    return '斯坦因博士和它对视了片刻。「……这次的实验和上次不一样，你放心。」'
  switch (m.species) {
    case 'joseph-community:pet_yuese':
      return '「嗯？已经是精灵王了？没关系，我们可以从这里继续。」'
    case 'pet_leiyi':
    case 'pet_kaisa':
    case 'pet_sadan':
      return '「奇怪……怎么感觉以前给你做过？」'
    case 'biluo-community:pet_biluo_xiaoyao':
    case 'biluo-community:pet_biluo_tiandao':
      return '斯坦因博士沉默了很久。「你是从哪个版本过来的？」'
    default:
      return ''
  }
}

function experiment(ctx: EventContext, m: Member): EventOption {
  const saved = ctx.current.run.eventPage?.path ?? []
  // Earlier checkpoints went straight from transformation to star and from armor to the result.
  const legacyStar = saved.includes('star') && !saved.includes('light')
  const legacyResult = legacyStar && saved.includes('again') && !saved.includes('complete')

  // Reconstruct only the chosen alternatives at forks already passed.
  function branches(keys: string[]) {
    const chosen = keys.find(key => saved.includes(key))
    return chosen ? [chosen] : keys
  }

  function finish(power: string, awakened: string) {
    const powered = power + '·' + awakened
    const armored = '圣甲·' + powered
    const complete = '完全体·' + armored
    const king = '王·' + complete
    const spirit = '圣灵·' + king
    const name = spirit + '·超'
    const result = page(
      'again',
      '？？？',
      '「谁规定超进化只能进行一次？」斯坦因博士擦了擦额头上的汗水，满意地向你展示了实验成果。\n' +
        name +
        '\n「好了！这样一来，它至少有两周的时间不会被淘汰了！」',
      [
        {
          key: 'thanks',
          label: '感谢博士',
          apply(c) {
            const team = c.run.team.map(member =>
              member.id === m.id ? { ...member, name, evolutionLimit: true as const } : member,
            )
            return { ...c, run: { ...c.run, team } }
          },
        },
      ],
    )
    const bless = page('spirit', '圣灵化', spirit + '\n「最后，再进行一次超进化！」', [result])
    const coronation = king + '\n「圣灵化！」'
    const crown = page('king', '王者进化', coronation, [bless])
    const ask = page('finished', '那实验结束了？', complete + '\n「完全体只是这一进化阶段的完全体。」', [crown])
    const proceed = page('continue', '继续进化', '「王者进化！」\n' + coronation, [bless])
    const finalForm = page('complete', '完全体', complete + '\n「很好，它现在已经是完全体了。」', [ask, proceed])
    const armor = page('armor', '圣甲', armored + '\n「完全体！」', [legacyResult ? result : finalForm])
    return page(power, power, powered + '\n「圣甲！」', [armor])
  }

  function confer(title: string, star: string) {
    const titled = star + '·' + title
    const awakened = titled + '·觉醒'
    const powers = branches(['神迹', '神遁']).map(power => finish(power, awakened))
    const question = page('question', '刚才不是觉醒过了吗？', awakened + '\n「那是普通的觉醒。」', powers)
    const awaken = page('awaken', '觉醒', awakened + '\n「神迹觉醒，还是神遁觉醒？」', [...powers, question])
    return page(title, title, titled + '\n「很好，接下来让它觉醒。」', [awaken])
  }

  const ancient = '远古' + m.name
  const paths = branches(['神化', '魔化']).map(path => {
    const changed = path + '·' + ancient
    const ascent = path === '神化' ? '圣化' : '冥化'
    const ascended = ascent + '·' + changed
    const light = '星光·' + ascended
    const shine = '星耀·' + light
    const star = '星魂·' + shine
    const titles = branches(['创世之帝', '混沌之皇', '万劫之尊', '永恒之主']).map(title => confer(title, star))
    const infuse = page('star', '注入星魂', star + '\n「足以统御一方了。按惯例，赐个尊号。」', titles)
    const radiate = page('shine', '星耀', shine + '\n「星魂！」', [infuse])
    const illuminate = page('light', '星光', light + '\n「星耀！」', [radiate])
    const ascend = page(ascent, ascent, ascended + '\n「接下来，注入星辰的力量。先从星光开始。」', [illuminate])
    return page(path, path, changed + '\n「' + path + '只是第一步。在此基础上，还可以进一步' + ascent + '。」', [
      legacyStar ? infuse : ascend,
    ])
  })
  const evolve = page(
    'evolve',
    '超进化',
    m.name + ' → ' + ancient + '\n「即使是超进化后的精灵，也依然受到凡俗力量的束缚。」',
    paths,
  )
  return {
    key: m.id,
    label: m.name,
    next: {
      cast: [m.species],
      text: m.name + '\n' + greeting(ctx, m) + '「首先，我们需要突破精灵原有的进化极限！」',
      options: [evolve],
    },
    apply: c => c,
  }
}

export const evolutionLimit: RoadEvent = {
  id: 'evolution-limit',
  rare: true,
  oneIn: 24,
  offer(ctx) {
    if (ctx.camp) return
    const { team, eventPage } = ctx.current.run
    // Only the selected member's tree is needed when replaying the saved path.
    const selected = eventPage?.path[1]
    const members = selected ? team.filter(m => m.id === selected) : team
    const decline: EventOption = { key: 'decline', label: '婉言谢绝', apply: c => c }
    return {
      title: '进化的尽头',
      text: '斯坦因博士正对着一块写满公式的黑板沉思。\n「伊特的研究证明了精灵进化具有多种可能性。但如果我们不改变进化的方向，而是不断延长进化的过程呢？」\n他转过身，邀请你参加一项新的实验。',
      options: [
        page('team', '选择队伍中的精灵', '「请让一只精灵站到仪器中央。」', [
          ...members.map(m => experiment(ctx, m)),
          decline,
        ]),
        decline,
      ],
    }
  },
}

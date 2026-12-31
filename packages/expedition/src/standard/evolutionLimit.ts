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

// Shuffle the slots, then consume each chain in order. Choices never draw fresh randomness.
function plan({ rng }: EventContext) {
  const chains = [
    ['change', 'ascend'],
    ['light', 'shine', 'star'],
    ['awaken', 'power'],
    ['complete', 'king'],
    ['title'],
    ['armor'],
    ['spirit'],
  ] as const
  const slots = chains.flatMap((chain, i) => chain.map(() => i))
  const next = chains.map(() => 0)
  return rng.shuffle(slots).map(i => chains[i][next[i]++])
}

function experiment(ctx: EventContext, m: Member, steps: ReturnType<typeof plan>): EventOption {
  const saved = ctx.current.run.eventPage?.path ?? []
  function branches(keys: string[]) {
    const chosen = keys.find(key => saved.includes(key))
    return chosen ? [chosen] : keys
  }

  function finish(name: string): EventOption {
    return page(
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
  }

  function advance(key: string, label: string, name: string, index: number, change?: string): EventOption {
    const caption = (index === 0 ? m.name + ' → ' : '') + name + '\n'
    function prompt(line: string, options: EventOption[]) {
      return page(key, label, caption + '「' + line + '」', options)
    }
    function prefix(id: string, word: string, button = word) {
      return advance(id, button, word + '·' + name, index + 1, change)
    }
    switch (steps[index]) {
      case 'change':
        return prompt(
          index < 5 ? '即使是超进化后的精灵，也依然受到凡俗力量的束缚。' : '神化，还是魔化？',
          branches(['神化', '魔化']).map(path => advance(path, path, path + '·' + name, index + 1, path)),
        )
      case 'ascend': {
        const ascent = change === '神化' ? '圣化' : '冥化'
        return prompt(change + '只是第一步。接下来，' + ascent + '！', [prefix(ascent, ascent)])
      }
      case 'light':
        return prompt(index < 5 ? '现在，注入星辰的力量。先从星光开始。' : '星光！', [prefix('light', '星光')])
      case 'shine':
        return prompt('星耀！', [prefix('shine', '星耀')])
      case 'star':
        return prompt('星魂！', [prefix('star', '星魂', '注入星魂')])
      case 'title':
        return prompt(
          index < 5 ? '足以统御一方了。按惯例，赐个尊号。' : '赐号！',
          branches(['创世之帝', '混沌之皇', '万劫之尊', '永恒之主']).map(title =>
            advance(title, title, name + '·' + title, index + 1, change),
          ),
        )
      case 'awaken':
        return prompt('让它觉醒。', [advance('awaken', '觉醒', name + '·觉醒', index + 1, change)])
      case 'power': {
        const powers = branches(['神迹', '神遁']).map(power => prefix(power, power))
        const question = page('question', '刚才不是觉醒过了吗？', name + '\n「那是普通的觉醒。」', powers)
        return prompt('神迹觉醒，还是神遁觉醒？', [...powers, question])
      }
      case 'armor':
        return prompt('圣甲！', [prefix('armor', '圣甲')])
      case 'complete': {
        const complete = '完全体·' + name
        const proceed = advance('continue', '继续进化', complete, index + 1, change)
        const ask = page('finished', '那实验结束了？', complete + '\n「完全体只是这一进化阶段的完全体。」', [proceed])
        return prompt('完全体！', [
          page('complete', '完全体', complete + '\n「很好，它现在已经是完全体了。」', [ask, proceed]),
        ])
      }
      case 'king':
        return prompt('王者进化！', [prefix('king', '王', '王者进化')])
      case 'spirit':
        return prompt('圣灵化！', [prefix('spirit', '圣灵', '圣灵化')])
      default:
        return prompt('最后，再进行一次超进化！', [finish(name + '·超')])
    }
  }

  return {
    key: m.id,
    label: m.name,
    next: {
      cast: [m.species],
      text: m.name + '\n' + greeting(ctx, m) + '「首先，我们需要突破精灵原有的进化极限！」',
      options: [advance('evolve', '超进化', '远古' + m.name, 0)],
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
    const steps = plan(ctx)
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
          ...members.map(m => experiment(ctx, m, steps)),
          decline,
        ]),
        decline,
      ],
    }
  },
}

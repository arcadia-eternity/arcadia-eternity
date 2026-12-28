import { StatType } from '@arcadia-eternity/const'
import type { RoadEvent } from '../world/events'
import { addCapsules, capsuleSupply } from '../run/capture'
import { pass } from './expeditions'
import { train } from './series'

// The furnace consumes every heart immediately. It shares the effort limits,
// and never creates a second inventory or a permanent stat bonus.
const kiln: RoadEvent = {
  id: 'fire-kiln',
  timing: 'growth',
  group: 'service',
  offer({ camp, region, content, current }) {
    if (camp || region !== 'fire') return
    const { run } = current
    const hearts = 1 + content.companions.benefits(run).embers
    const attributes = [
      [StatType.atk, '物攻'],
      [StatType.spa, '特攻'],
    ] as const
    const options = run.team.flatMap(m =>
      attributes.flatMap(([stat, name]) => {
        const training = train(m, stat, hearts * 10)
        if (!training) return []
        return [
          {
            key: m.id + '-' + stat,
            label: m.name + ' · ' + name + ' +' + training.gain,
            detail: '熔炼火环之心 ×' + hearts,
            effort: training.effort,
            apply: training.apply,
          },
        ]
      }),
    )
    if (!options.length) return
    return {
      title: '火环熔炉',
      text: hearts > 1 ? '同行的火环又凝出一枚火环之心。' : '余烬里还留着一枚火环之心。',
      options: [...options, pass],
    }
  },
}
const airdrop: RoadEvent = {
  id: 'airdrop',
  group: 'service',
  offer({ camp, content, current }) {
    if (camp || !content.companions.benefits(current.run).supply) return
    const n = Math.min(99 - current.run.capsules.regular, capsuleSupply.regular.amount)
    if (!n) return
    return {
      title: '空投补给',
      text: '克里普特钻出云层，翅膀下还夹着勘探队的补给箱。',
      options: [
        {
          key: 'stock',
          label: '补充普通胶囊 ×' + n,
          apply: c => addCapsules(c, 'regular'),
        },
      ],
    }
  },
}
export const companionEvents: readonly RoadEvent[] = [kiln, airdrop]

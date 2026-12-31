import { createApp, h } from 'vue'
import ItemIcon from '@/features/expedition/ItemIcon.vue'
import { loadExpeditionArt } from '@/features/expedition/expeditionArt'
import { rewardIcon } from '@/features/expedition/itemArt'

export async function mountExpeditionIcons() {
  await loadExpeditionArt()
  const target = document.createElement('div')
  target.id = 'expedition-icons'
  document.body.append(target)
  createApp({
    render: () =>
      h('div', [
        ...[
          'training.level',
          'nature.Adamant',
          'training.10',
          'training.15',
          'training.40',
          'training.iv.basic',
          'training.iv.medium',
          'training.iv.high',
          'training.iv.supreme',
          'flywheel',
          'yite-king-badge',
          'resonance-crystal',
          'star-circuit',
          'undying-flame',
          'dawn-feather',
          'war-furnace',
          'eternal-heart',
          'infinite-ring',
          'prism',
          'genesis-seed',
          'radar',
          'effort-amplifier',
          'incubator',
          'extension',
          'medical-amp',
          'advanced-catcher',
          'emblem-sensor',
          'scanner',
          'potential',
          'baton',
          'coin-bell',
          'treasure-bowl',
        ].map(id => h(ItemIcon, { 'data-icon': id, icon: rewardIcon(id) })),
        h(ItemIcon, { 'data-icon': 'gem', icon: rewardIcon('aim.steady') }),
        h(ItemIcon, { 'data-icon': 'emblem', icon: rewardIcon('emblem') }),
        h(ItemIcon, { 'data-icon': 'gift', icon: { asset: 'items-201080' } }),
        h(ItemIcon, { 'data-icon': 'missing', icon: { ...rewardIcon('aim.steady'), asset: 'absent' } }),
      ]),
  }).mount(target)
}

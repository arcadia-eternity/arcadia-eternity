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
        h(ItemIcon, { 'data-icon': 'gem', icon: rewardIcon('gem.cover') }),
        h(ItemIcon, { 'data-icon': 'emblem', icon: rewardIcon('emblem') }),
        h(ItemIcon, { 'data-icon': 'missing', icon: { ...rewardIcon('gem.cover'), asset: 'absent' } }),
      ]),
  }).mount(target)
}

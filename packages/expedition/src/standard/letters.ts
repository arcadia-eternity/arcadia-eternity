import type { RoadEvent } from '../world/events'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'
import { pass } from './expeditions'

const postmark = 'post-herald'
const post: RoadEvent = {
  id: 'post',
  once: 'post',
  offer({ content, camp, chapter, region }) {
    if (camp || region !== 'fly' || chapter >= breaks.length - 2 || !content.forSpecies('pet_anji')) return
    return {
      title: '飞翼空港的信',
      speaker: 'pet_anji',
      text: '信封洇湿了，只剩一枚羽冠和半面钟。旁边的合照上，安吉正站在时镜之岛的钟楼前。',
      options: [
        {
          key: 'clock',
          label: '送到时镜之岛',
          detail: '安吉回信 · 预览下一地区的野生遭遇',
          apply: c => ({
            ...c,
            run: { ...c.run, scoutedUntil: Math.max(c.run.scoutedUntil ?? 0, breaks[chapter + 2]) },
          }),
        },
        {
          key: 'post',
          label: '请羽冠之岛的邮差转交',
          detail: '下一处营地收到回信',
          apply: c => ({
            ...c,
            run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), postmark] },
          }),
        },
        pass,
      ],
    }
  },
}

const postcard: RoadEvent = {
  id: 'postcard',
  once: 'postcard',
  milestone: run => breaks.slice(1).some(n => n === run.wins) && !!run.spentInvites?.includes(postmark),
  offer({ current, camp, world }) {
    if (!camp || !current.run.spentInvites?.includes(postmark)) return
    const chapter = chapterFor(current.run.wins) - 1
    if (world.region(current.run.path![chapter]).id !== 'fly') return
    return {
      title: '盖了两枚邮戳的回信',
      text: '信从羽冠之岛寄出，在时镜之岛盖了第二枚邮戳。安吉在钟面旁画了一枚小小的对勾。',
      options: [{ key: 'read', label: '收起明信片', apply: c => c }],
    }
  },
}

export const letterEvents: readonly RoadEvent[] = [post, postcard]

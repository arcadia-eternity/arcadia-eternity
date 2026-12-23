import { page } from './series'
import type { RoadEvent } from '../world/events'
import { breaks } from '../world/registry'
import { chapterFor } from '../world/schedule'
import { pass } from './expeditions'

const postmark = 'post-herald'
const post: RoadEvent = {
  id: 'post',
  timing: 'growth',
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
          detail: '下一处营地凭双邮戳进入邮务亭，选一份补给',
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
      text: '把两枚邮戳对着火光一照，钟楼背后浮出一道小门。安吉在旁边画了个箭头：「邮差换班前，敲两下。」',
      options: [
        page(
          'knock',
          '敲两下门',
          '邮差推开小窗。「安吉留了两个包裹，你挑一个，另一个我带给下一班船。」',
          [
            {
              key: 'wind',
              label: '取走风羽',
              detail: '下一战首发速度 +1 级',
              apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
            },
            {
              key: 'letter-ticket',
              label: '拆开信封',
              detail: '普通扭蛋券 ×1',
              apply: c => ({
                ...c,
                profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
              }),
            },
          ],
          '邮务亭 · 风羽或普通扭蛋券',
        ),
        { key: 'read', label: '收起明信片，给下一班船留两份', detail: '放弃补给', apply: c => c },
      ],
    }
  },
}

export const letterEvents: readonly RoadEvent[] = [post, postcard]

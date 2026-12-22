import { Element } from '@arcadia-eternity/const'
import type { EventContext, EventOption } from '../world/events'
import { guestAlternatives } from './guestGifts'
import { scout } from './series'
import { breaks } from '../world/registry'

export function campDreams(ctx: EventContext): EventOption[] {
  const {
    current: { run },
    world,
    content,
    chapter,
    region,
  } = ctx
  if (chapter >= 5 || !content.companions.dream(run)) return []
  const options: EventOption[] = []
  const missed = run.missed
  if (missed && missed.wins > breaks[chapter]) {
    const name = world.name(missed.species)
    options.push({
      key: 'dream',
      label: '入梦 · ' + name,
      detail: '「还惦记白天那只' + name + '呀？闭上眼睛，想想它的样子。」 · 替换下一场野战',
      apply: c => ({
        ...c,
        run: { ...c.run, dream: { wins: run.wins, species: missed.species, source: missed.wins } },
      }),
    })
  }
  const grass = region === 'grass'
  if (!grass && region !== 'water') return options
  const species = grass ? 'pet_gusi' : 'pet_hema'
  const guide = run.team.find(m => content.forSpecies(m.species)?.starter === 'pet_fala')
  if (!guide || !content.forSpecies(species) || run.seenEvents?.includes('guest/' + species)) return options
  const back: EventOption = {
    key: 'back',
    label: grass ? '让它好好睡吧' : '明天还要赶路呢',
    detail: '返回营地',
    returnToRoot: true,
    apply: c => c,
  }
  const catchPet: EventOption = {
    key: species,
    label: grass ? '拨开荆棘，去找古斯' : '追上荷玛',
    detail: '替换下一场野战 · 可捕捉',
    apply: c => ({ ...c, run: { ...c.run, dream: { wins: run.wins, species, source: 'camp' } } }),
  }
  const choices = [catchPet]
  const look: EventOption = {
    key: 'watch',
    label: grass ? '记下荆棘间的小路' : '陪乌达从云上看清前路',
    detail: '侦察下一区域 · 放弃捕捉',
    apply: c => scout(c, chapter + 1),
  }
  const canScout = (run.scoutedUntil ?? 0) < breaks[chapter + 2]
  if (grass) {
    const { wounded, tend } = guestAlternatives(ctx)
    if (wounded) choices.push(tend('rest', '让同伴在叶子下补一觉'))
    else if (canScout) choices.push(look)
  } else {
    const flier = run.team.find(
      m => m.hp > 0 && m.skills.some(id => content.index.getSkill(id).element === Element.Flying),
    )
    if (flier && !run.tailwind)
      choices.splice(0, 1, {
        ...catchPet,
        label: '让' + flier.name + '示范飞行，追上荷玛',
        detail: catchPet.detail + ' · 首发速度 +1 级',
        apply: c => {
          const next = catchPet.apply(c)
          return { ...next, run: { ...next.run, tailwind: true } }
        },
      })
    if (canScout) choices.push(look)
  }
  options.unshift({
    key: 'night',
    label: grass ? '跟' + guide.name + '去看看小小葵' : '跟' + guide.name + '去溪边看看',
    detail: grass ? '小小葵的梦境' : '乌达的梦境',
    apply: c => c,
    next: {
      speaker: guide.species,
      title: grass ? '小小葵的梦境' : '乌达的梦境',
      location: grass ? '小小葵的梦境' : '乌达的梦境',
      text: grass
        ? '夜深了，' +
          guide.name +
          '从睡袋里钻出来，拉了拉你的衣角。「嘘，附近有只小小葵在做梦。它好像被什么吓着了……」\n小小葵翻了个身。梦里的荆棘松开了，叶子背后蜷着一只发抖的古斯。'
        : '半夜，' +
          guide.name +
          '趴在溪边，盯着水面冒出来的一串气泡。「你猜乌达在梦里干什么？它在天上飞呢！」\n白雾散开，荷玛扇动长耳朵，乌达紧跟在它身后，摇摇晃晃地穿过云层。',
      options: [...choices, back],
    },
  })
  return options
}

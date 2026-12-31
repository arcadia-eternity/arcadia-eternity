import { fatigue, scout as scoutReport } from '../modifiers/definitions'
import { trainingLimits, type StatType } from '@arcadia-eternity/const'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import type { Journey, Member, Run } from '../run/state'
import { loadout } from '../world/roster'
import { schedule } from '../world/schedule'
import { breaks } from '../world/registry'

export const knows = (run: Run, flag: string) => run.storyFlags?.includes(flag)
export function note(c: Journey, flag: string): Journey {
  return { ...c, run: { ...c.run, storyFlags: [...new Set([...(c.run.storyFlags ?? []), flag])] } }
}
export function canScout(run: Run, chapter: number) {
  return (scoutReport.get(run) ?? 0) < breaks[chapter + 1]
}
export function scout(c: Journey, chapter: number): Journey {
  return scoutReport.grant(c, breaks[chapter + 1])
}
export function page(key: string, label: string, text: string, options: EventOption[], detail?: string): EventOption {
  return { key, label, detail, next: { text, options }, apply: c => c }
}
// Keep the original choice key for visit records and ambushes. Only the last page spends resources.
export function reply(option: EventOption, text: string): EventOption {
  const finish = { ...option, label: '继续', detail: undefined }
  return { ...page(option.key, option.label, text, [finish], option.detail), disabled: option.disabled }
}

export const back: EventOption = { key: 'back', label: '返回', returnToRoot: true, apply: c => c }

export function train(member: Member, stat: StatType, amount: number) {
  const room = trainingLimits.effortTotal - Object.values(member.evs).reduce((sum, n) => sum + n, 0)
  const gain = Math.min(amount, room, trainingLimits.effort - member.evs[stat])
  if (gain <= 0) return
  return {
    gain,
    effort: { member: member.id, gains: { [stat]: gain } },
    apply(c: Journey) {
      const team = c.run.team.map(m =>
        m.id === member.id ? { ...m, evs: { ...m.evs, [stat]: m.evs[stat] + gain } } : m,
      )
      return { ...c, run: { ...c.run, team } }
    },
  }
}

export function contest(ctx: EventContext, id: string, place: string, guest: EventOption) {
  const {
    current: { run },
    rng,
    content: { rewards },
    openSlots,
  } = ctx
  const invite = openSlots.length > 0 && rng.nextInt(0, 1) === 1
  function finalist(option: EventOption, medal = true): EventOption {
    if (!openSlots.length || (!medal && !invite)) return option
    return {
      ...option,
      apply: c => (medal ? note(option.apply(c), 'medal-' + id) : option.apply(c)),
      contract: {
        stages: [
          {
            at: openSlots[0],
            optional: true,
            title: '凤凰杯决赛',
            location: place,
            roster: ['pet_fennisidi'],
            recruit: 'pet_fenni',
            objective: { kind: 'limit', turns: 10 },
            detail: medal
              ? '芬尼斯蒂把奖章翻到背面。「现在，裁判就看不见你得过几次第一了。请。」'
              : '芬尼斯蒂收起双翼。「你似乎比冠军还忙。留一场给我，如何？」',
            acceptDetail: '10 回合内取胜',
          },
        ],
      },
    }
  }
  const options: EventOption[] = []
  let text: string
  let speaker: string
  if (id === 'phoenix-fishing') {
    speaker = 'pet_ruikeke'
    text = '瑞克克抱住了鱼竿。「瓶子，瓶子！鱼嘴边那根红绳是我给主人系的！」大鱼拖着许愿瓶游向漩涡，裁判举起了终场旗。'
    const won = rng.nextInt(0, 1) === 1
    const result = won
      ? finalist({ key: 'land', label: '称重领奖', apply: c => c })
      : {
          key: 'ticket',
          label: '收好扭蛋券',
          detail: '普通扭蛋券 ×1',
          apply: (c: Journey) => ({
            ...c,
            profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
          }),
        }
    options.push(
      page(
        'net',
        '连鱼带瓶抄上来',
        won
          ? '哨声刚响，秤杆就翘上了天。瑞克克忙着解绳子，头也没抬。「第一？你快帮我拧一下瓶盖！」'
          : '鱼尾拍破了网底。瑞克克倒出瓶子里的水，一张扭蛋券粘在了你的手背上。',
        [result],
      ),
    )
    if (knows(run, 'buoy-knot'))
      options.push(finalist({ key: 'rope', label: '把红绳挂回浮标，腾手收竿', apply: c => c }))
  } else if (id === 'garden') {
    speaker = 'pet_bifulai'
    text =
      '两支队伍把旗子插进了同一个花盆。碧芙莱收了屏。「又要我保佑哪边赢呀？」两队的花环各缺半圈，拼在一起倒正合适。'
    options.push(
      page('weave', '摘下旗子，合编花环', '碧芙莱挑出一朵歪了的花，重新别好。「这回站近点儿。你们两边都得看得见。」', [
        finalist({ key: 'share', label: '两队一起领奖', apply: c => c }),
      ]),
    )
    const fruit = rewards.findItem('training.10')
    if (fruit) {
      const attrs = ['atk', 'spa'] as const
      const targets = new Set(fruit.targets(run))
      for (const [index, member] of run.team.entries()) {
        if (!attrs.every(stat => targets.has(member.id + '/' + stat))) continue
        // Both fruits use the same effort budget. Apply them in order for the preview too.
        const apply = (c: Journey) =>
          attrs.reduce((s, stat) => fruit.apply(s, member.id + '/' + stat, rewards.benefits(s.run)), c)
        const after = apply(ctx.current).run.team[index].evs
        options.push({
          key: 'solo-' + member.id,
          label: '单独交花参评',
          detail: '物攻、特攻各一份初级学习力果实',
          rewardId: fruit.id,
          effort: { member: member.id, gains: { atk: after.atk - member.evs.atk, spa: after.spa - member.evs.spa } },
          apply,
        })
      }
    }
  } else {
    speaker = 'pet_loulansi'
    text = '炉火灭了。楼兰斯缩着脖子。「大侠，替我挡一挡？我一着急，背上就……」汤咕嘟了一声。它背上的火苗恰好够到锅底。'
    const pan = rng.shuffle(
      rewards.items.filter(r => r.category === 'relic' && r.rarity === 'common' && run.modifiers.relics[r.id]),
    )[0]
    if (pan) {
      for (const gem of rng.shuffle(
        rewards.items.filter(r => r.gem && r.rarity === 'rare' && r.bind?.mode === 'choice'),
      )) {
        const target = gem.targets(run).find(t => !gem.offerWhen || gem.offerWhen(t))
        if (!target) continue
        const [owner, skill] = target.split('/')
        const member = run.team.find(m => m.id === owner)!
        options.push(
          finalist({
            key: 'cook',
            label: '垫高锅架，和楼兰斯一起掌勺',
            detail: '失去' + pan.title + ' · ' + member.name + ' · ' + gem.title,
            skill,
            rewardId: gem.id,
            apply(c) {
              const next = { ...c, run: rewards.consumeRelic(c.run, pan.id) }
              return gem.apply(next, target, rewards.benefits(next.run))
            },
          }),
        )
        break
      }
    }
    if (run.team.some(m => m.hp < 1))
      options.push({
        key: 'soup',
        label: '端下锅，趁热分给队友',
        detail: '全队恢复 40% 最大体力',
        apply: c => ({ ...c, run: { ...c.run, team: c.run.team.map(m => ({ ...m, hp: Math.min(1, m.hp + 0.4) })) } }),
      })
    if (!options.some(o => o.key === 'cook'))
      options.push(finalist({ key: 'fire', label: '替楼兰斯挡风，守住灶火', apply: c => c }))
  }
  options.push(finalist(guest, false))
  return { text, speaker, options }
}

export const stoneDoor: RoadEvent = {
  id: 'stone-door',
  timing: 'adventure',
  contracts: true,
  recruits: [{ species: 'pet_shajita', source: '沙之迷穴 · 砂吉塔的石门' }],
  offer({ camp, region, openSlots, current: { run }, rng, content, world, chapter }) {
    const species = 'pet_shajita'
    const at = openSlots[0]
    if (camp || !['ground', 'sand'].includes(region) || at !== run.wins || !content.forSpecies(species)) return
    const rewards = content.rewards
    const loot = rng
      .shuffle(
        rewards.items.filter(r => r.category === 'relic' && r.rarity === 'common' && r.targets(run).includes('party')),
      )
      .slice(0, 3)
    const options: EventOption[] = []
    if (loot.length === 3) {
      const extra = loot[2]
      const split = loot.slice(0, 2).map((item, i) => {
        const take = (c: Journey) => item.apply(c, 'party', rewards.benefits(c.run))
        const endings: EventOption[] = [
          {
            key: 'guide-' + i,
            label: '把第三件留给吉吉',
            detail: '获得' + item.title + ' · 侦察本区',
            apply: c => scout(note(take(c), 'guide-favor'), chapter),
          },
          {
            key: 'greed-' + i,
            label: '拿走第三件',
            detail: item.title + '、' + extra.title + ' · 下一战初怒 −15',
            apply(c) {
              const next = extra.apply(take(c), 'party', rewards.benefits(c.run))
              return fatigue.grant(next)
            },
          },
        ]
        if (fatigue.get(run))
          endings.push({
            key: 'return-' + i,
            label: '把第三件退回箱底',
            detail: '获得' + item.title + ' · 解除下场初怒惩罚',
            apply: c => fatigue.remove(take(c)),
          })
        return page(
          'pick-' + i,
          '挑走' + item.title,
          '吉吉把另一件揣进怀里。「这第三件……咱俩谁算数好来着？」箱底传来砂吉塔的声音。「我算得可清楚了。」',
          endings,
          item.detail,
        )
      })
      options.push(
        page(
          'align',
          '趁它弯腰，引到门前',
          '宝石隔着肚皮连成一线，石门开了。吉吉导游：「一人一半。说好的，你先挑！」',
          split,
        ),
      )
    }
    if (!options.length)
      options.push({
        key: 'guide',
        label: '跟吉吉返回补给站',
        detail: '侦察本区剩余野生遭遇',
        apply: c => scout(c, chapter),
      })
    const level = schedule(world, run, run.path!)[0].level
    const moves = loadout(content.index, species, level)
    options.push({
      key: 'duel',
      label: '挑战砂吉塔',
      detail: '捕捉战 · 放弃分宝',
      contract: {
        stages: [
          {
            at,
            title: '砂吉塔的石门',
            location: '沙之迷穴',
            roster: [species],
            wild: true,
            recruit: species,
            moves,
            recruitMoves: moves,
            detail: '可捕捉砂吉塔',
          },
        ],
      },
      apply: c => c,
    })
    return {
      speaker: species,
      title: '砂吉塔的石门',
      text: '砂吉塔：「就算知道要把宝石排成一条线，也休想知道我把它们吞到哪儿去了！」吉吉导游：「你肚子里最左边那颗，好像还歪着。」砂吉塔低头去看。',
      options,
    }
  },
}

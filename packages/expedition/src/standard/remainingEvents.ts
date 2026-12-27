import { upgrade } from './challenges'
import { redBaitCatch } from './guestStories'
import { knows, note, page, scout } from './series'
import { guardianWarning } from './guardians'
import type { EventOption, RoadEvent, Stage } from '../world/events'
import { exits, firstTrialChapter, schedule } from '../world/schedule'
import { breaks } from '../world/registry'
import { guardianSpecies, join, remember, yiteMemory } from './growthEvents'
import { accept, pass, storySlots } from './expeditions'

const prophecy: RoadEvent = {
  id: 'prophecy-fragments',
  timing: 'adventure',
  once: 'prophecy-fragments',
  rare: true,
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.camp ||
      ctx.region !== 'water' ||
      ctx.chapter + 1 < firstTrialChapter ||
      ctx.chapter >= 3 ||
      run.routeErrand ||
      !ctx.content.forSpecies(guardianSpecies)
    )
      return
    if (!exits(ctx.world, run.seed, run.path!, true).includes('grass')) return
    const restore: EventOption = {
      key: 'restore',
      label: '留下「治好我的身体」',
      detail: '下一区可选草目试炼 · 或为一名伤员恢复 50% 体力',
      apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'prophecy', chapter: ctx.chapter + 1 } } }),
    }
    const trade: EventOption = {
      key: 'trade',
      label: '用残页换一张扭蛋券',
      detail: '普通扭蛋券 ×1',
      apply: c => ({
        ...c,
        profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
      }),
    }
    return {
      title: '目灵兽预言残页',
      text: '占卜婆婆捞起一页约瑟日志。「艾德华求目灵兽治好他的身体。瞧，他把这行字划掉了。」水渍下还有一行更深的笔迹。',
      options: [
        restore,
        page(
          'ink',
          '迎着光看第二行',
          '「再给我力量，好让他们也像拥戴哥哥那样拥戴我。」婆婆把纸翻了个面。「两行字叠在一起，拓下来只能留一行。你要哪句？」',
          [
            restore,
            {
              key: 'power',
              label: '拓下「给我力量」',
              detail: '下一区可选草目试炼 · 或使下一战初怒 +30（不叠加）',
              apply: c => note(restore.apply(c), 'prophecy-power'),
            },
            trade,
            pass,
          ],
          '另一行可换取初怒，仍可前往草目',
        ),
        trade,
        pass,
      ],
    }
  },
}

const prophecyArrival: RoadEvent = {
  id: 'prophecy-arrival',
  once: 'prophecy-arrival',
  contracts: true,
  milestone: run => run.routeErrand?.kind === 'prophecy' && run.wins === breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const { run } = ctx.current
    if (run.routeErrand?.kind !== 'prophecy' || run.wins !== breaks[run.routeErrand.chapter] + 1) return
    const site = ctx.world.region(ctx.region).trial
    const at = ctx.openSlots.find(at => at > run.wins)
    const power = knows(run, 'prophecy-power')
    const choices: EventOption[] = []
    const grass = ctx.region === 'grass'
    const claimed = run.spentInvites?.includes('trace-grass')
    const canTrack =
      ctx.chapter >= firstTrialChapter && grass && site?.species === guardianSpecies && at !== undefined && !claimed
    if (canTrack) {
      const detail = [guardianWarning(guardianSpecies), '全队倒下则结束远征', '胜利后全队复活并回满体力，可招募目灵兽']
        .filter(Boolean)
        .join(' · ')
      choices.push({
        key: 'track',
        label: '把残页嵌回目灵祭台',
        detail: '第 ' + (at + 1) + ' 战前可谢绝 · ' + detail,
        apply: c => c,
        contract: {
          once: 'trace-grass',
          stages: [
            {
              at,
              title: '目灵兽的试炼',
              location: site.location,
              roster: [guardianSpecies],
              challenge: true,
              optional: true,
              recruit: guardianSpecies,
              detail: '残页严丝合缝地嵌进祭台。目灵兽看了一眼你拓下的那行字。「这是艾德华的愿望。你的呢？」',
              acceptDetail: detail,
            },
          ],
        },
      })
    }
    const cost = canTrack ? ' · 放弃这次试炼邀请' : ''
    if (power && !run.nextRage)
      choices.push({
        key: 'rage',
        label: '念出求取力量的愿望',
        detail: '下一战初怒 +30' + cost,
        apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
      })
    if (!power)
      for (const member of run.team.filter(m => m.hp < 1))
        choices.push({
          key: member.id,
          label: '替' + member.name + '许下康复的愿望',
          detail: (member.hp ? '恢复 50% 体力' : '复活至 50% 体力') + cost,
          apply: c => ({
            ...c,
            run: {
              ...c.run,
              team: c.run.team.map(m => (m.id === member.id ? { ...m, hp: Math.min(1, m.hp + 0.5) } : m)),
            },
          }),
        })
    const place = canTrack
      ? '祭台上正好缺了这一角。'
      : !grass
        ? '草目已经远了。隔着纸，仍能摸到艾德华用力写下的字迹。'
        : claimed
          ? '祭台上的日志已经补齐了。'
          : '通往祭台的路封住了。'
    choices.push({ ...pass, label: '把残页夹回日志' })
    return {
      title: '残页的归处',
      text:
        place +
        (power ? '「给我力量。」纸上的墨迹像脉搏一样跳动。' : '「治好我的身体。」被划掉的那一行，又慢慢浮了出来。'),
      options: choices,
    }
  },
}

const determination: RoadEvent = {
  id: 'determination',
  timing: 'localAdventure',
  contracts: true,
  rare: true,
  recruits: [{ species: 'pet_ailixisi', source: '微光湖畔 · 一百次方决心' }],
  offer(ctx) {
    const slots = storySlots(ctx)
    if (ctx.camp || ctx.region !== 'psychic' || slots.length < 2 || !ctx.content.forSpecies('pet_ailixisi')) return
    const final: Stage = {
      at: slots[1],
      optional: true,
      title: '艾丽希斯的试炼',
      location: '微光湖畔',
      roster: ['pet_ailixisi'],
      challenge: true,
      recruit: 'pet_ailixisi',
      objective: { kind: 'limit', turns: 10 },
      detail: '10 回合内取胜招募艾丽希斯',
    }
    const first: Stage = {
      at: slots[0],
      title: '湖畔初试',
      location: final.location,
      roster: final.roster,
      objective: { kind: 'retreat', turns: 3 },
      detail: '撑过 3 回合或击败艾丽希斯',
    }
    const challenge = accept('challenge', '逆流而上，接受初试', first, final)
    const insist = accept(
      'persist',
      '陪他们多撑两回合',
      { ...first, objective: { kind: 'retreat', turns: 5 }, detail: '撑过 5 回合或击败艾丽希斯' },
      {
        ...final,
        objective: { kind: 'limit', turns: 15 },
        detail: '「又——回来——好。」15 回合内取胜招募艾丽希斯',
      },
    )
    return {
      title: '一百次方决心',
      speaker: 'pet_ailixisi',
      text: '几个小赛尔顺着湖水漂到了岸边。「我连第三回合都没撑过去……」湖心传来断断续续的声音。「还——来——吗？」',
      options: [
        challenge,
        page(
          'shore',
          '扶起岸边的小赛尔',
          '「你再去一次，我就跟上。」他把手伸给你。艾丽希斯收起翅膀，湖水退下去一截。「等——你们——」',
          [insist, challenge, pass],
          '初试坚持更久，终试多给 5 回合',
        ),
        pass,
      ],
    }
  },
}

const champions: RoadEvent = {
  id: 'track-champions',
  timing: 'adventure',
  once: 'track-champions',
  contracts: true,
  rare: true,
  recruits: [{ species: 'pet_mogu', source: '三八跑道线 · 双雄战' }],
  offer(ctx) {
    const slots = ctx.openSlots
    if (ctx.camp || ctx.region !== 'sand' || !slots.length) return
    const { content, current, world } = ctx
    const bird = 'pet_shahuangniao'
    const hammer = 'pet_juchuimogu'
    if (![bird, hammer, 'pet_mogu'].every(s => content.forSpecies(s))) return
    const first: Stage = {
      at: slots[0],
      title: world.name(bird),
      location: '三八跑道线',
      roster: [bird],
      detail: '击败沙皇鸟，夺下钥匙',
    }
    const last: Stage = {
      ...first,
      title: world.name(hammer),
      roster: [hammer],
      recruit: 'pet_mogu',
      detail: '再胜巨锤莫古，招募莫古',
    }
    // Never push a trainer or a reserved encounter out of the way.
    const partner =
      slots[1] === slots[0] + 1
        ? accept('partner', '双雄连战', first, { ...last, at: slots[1] })
        : accept('partner', '双雄同场迎战', {
            ...first,
            title: '三八双雄',
            roster: [bird, hammer],
            recruit: 'pet_mogu',
            detail: '一场内依次击败沙皇鸟、巨锤莫古，招募莫古',
          })
    const options: EventOption[] = [partner]
    const emblem = content.rewards.items.find(item => item.id === 'emblem')
    const target = emblem?.targets(current.run)[0]
    if (target && slots.length > 1) {
      const [owner] = target.split('/')
      const mark = target.slice(owner.length + 1)
      const recipient = current.run.team.find(m => m.id === owner)!
      options.push({
        ...accept(
          'emblem',
          '替双雄守住出口',
          {
            ...last,
            recruit: undefined,
            objective: { kind: 'retreat', turns: 3 },
            detail: '对巨锤莫古撑过 3 回合或取胜',
          },
          {
            ...first,
            at: slots[1],
            detail:
              '第 ' + (slots[1] + 1) + ' 战击败沙皇鸟，为' + recipient.name + '装备纹章；不再适配时改发普通扭蛋券 ×1',
          },
        ),
        emblem: mark,
        apply: c => note(c, 'champion-mark/' + target),
      })
    }
    const veteran = current.run.team.find(
      m => m.hp > 0 && ['pet_qiuding', 'pet_badu'].includes(content.forSpecies(m.species)?.starter ?? m.species),
    )
    if (veteran)
      options.push(
        accept('relay', '让' + veteran.name + '带路，直奔牢门', {
          ...last,
          objective: { kind: 'protect', member: veteran.id },
          detail: '只战巨锤莫古 · ' + veteran.name + '存活至胜利可招募莫古',
        }),
      )
    return {
      title: '三八双雄战',
      location: first.location,
      cast: [bird, hammer],
      text:
        '沙皇鸟把一串旧钥匙丢在跑道上。巨锤莫古指着铁笼上凹进去的锤印。当年它俩一个抢钥匙，一个砸锁，把斗鸡场里的精灵全放了出来。' +
        (veteran ? veteran.name + '认出了表演赛用过的近道。' : ''),
      options: [...options, pass],
    }
  },
  reward(c, i, stage, content) {
    if (i !== 1 || stage.recruit) return c
    const emblem = content.rewards.items.find(item => item.id === 'emblem')
    const targets = emblem?.targets(c.run) ?? []
    const promised = c.run.storyFlags?.find(f => f.startsWith('champion-mark/'))?.slice('champion-mark/'.length)
    const target = promised ? targets.find(t => t === promised) : targets[0]
    if (emblem && target) return emblem.apply(c, target, content.rewards.benefits(c.run))
    if (!promised) return c
    return {
      ...c,
      profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
    }
  },
}

const dawn: RoadEvent = {
  id: 'satan-dawn',
  timing: 'challenge',
  once: 'satan-dawn',
  rare: true,
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'ground' || !ctx.content.forSpecies('pet_sadan')) return
    const note = '七日破晓 · 忏悔魔芯照出了冥王失落的记忆。'
    if (ctx.current.profile.discoveries?.some(n => n.species === 'pet_sadan' && n.source === note)) return
    return {
      title: '冥王七日破晓',
      text: '忏悔魔芯里，撒旦背对着初升的太阳。身后是他走过的黑夜，脚下的影子一直伸到群山尽头。魔芯裂了，只够再看一眼。',
      options: [
        {
          key: 'read',
          label: '看他如何熬过第七夜',
          detail: '登记撒旦异闻 · 优质扭蛋券 ×1',
          apply(c) {
            const next = remember(c, 'pet_sadan', note)
            return {
              ...next,
              profile: { ...next.profile, tickets: { ...next.profile.tickets, plus: next.profile.tickets.plus + 1 } },
            }
          },
        },
        {
          key: 'shadow',
          label: '沿他的影子看清前路',
          detail: '登记撒旦异闻 · 侦察本区剩余野生遭遇 · 下一战初怒 +30（不叠加）',
          apply(c) {
            const next = scout(remember(c, 'pet_sadan', note), ctx.chapter)
            return { ...next, run: { ...next.run, nextRage: 30 } }
          },
        },
        pass,
      ],
    }
  },
}

const baitFlag = 'fire-fishing-bait'
const bait: RoadEvent = {
  id: 'fire-bait',
  timing: 'meeting',
  once: 'fire-bait',
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'fire' || !ctx.content.forSpecies('pet_mika')) return
    const end = breaks[ctx.chapter + 1] - 1
    const run = ctx.current.run
    if (
      !Array.from({ length: end - run.wins }, (_, i) => run.wins + i + 1).some(
        at => schedule(ctx.world, { ...run, wins: at - 1 }, run.path!)[0].location === '赤链山脉',
      )
    )
      return
    const red = redBaitCatch(ctx)
    return {
      title: '辛勤鱼饵',
      text: '渔夫往钩上撒了一撮金粉。「只剩一根线。钓金鱼小米就把它留在这里，过山时记得回来收竿。」',
      options: [
        {
          key: 'take',
          label: '挂上金粉饵',
          detail: '经过赤链山脉后收画 · 登记米咔异闻',
          apply: c => ({
            ...c,
            run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), baitFlag] },
          }),
        },
        ...(red
          ? [red]
          : [
              {
                key: 'water',
                label: '把鱼饵撒向上游',
                detail: '沿鱼群侦察本区剩余野生遭遇',
                apply: (c: typeof ctx.current) => scout(c, ctx.chapter),
              },
            ]),
        pass,
      ],
    }
  },
}
const fish: RoadEvent = {
  id: 'fire-fishing',
  once: 'fire-fishing',
  milestone: run => !!run.spentInvites?.includes(baitFlag),
  offer(ctx) {
    const { run } = ctx.current
    if (
      ctx.region !== 'fire' ||
      !run.spentInvites?.includes(baitFlag) ||
      schedule(ctx.world, { ...run, wins: run.wins - 1 }, run.path!)[0].location !== '赤链山脉'
    )
      return
    const origin = '赤链山脉 · 金鱼小米与劳动节米咔'
    const seen = ctx.current.profile.discoveries?.some(d => d.species === 'pet_mika' && d.source === origin)
    return {
      title: '赤链山脉的金鱼小米',
      text: '金鱼小米一甩尾巴，画纸上洒满了金点。米咔把小铲子往肩上一扛，摆了个和画里一模一样的姿势。画角的日期是「2014 年 5 月」。',
      options: [
        {
          key: 'record',
          label: '收起纪念画',
          detail: seen ? '已登记米咔异闻' : '登记米咔异闻',
          apply: c => remember(c, 'pet_mika', origin),
        },
        {
          key: 'send',
          label: '把画寄给教你钓鱼的渔夫',
          detail: '收到普通扭蛋券 ×1' + (seen ? '' : ' · 放弃登记异闻'),
          apply: c => ({
            ...c,
            profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
          }),
        },
      ],
    }
  },
}

const bladeMaterial = 'imperial-blade-ore'
function bladeFinish(region: string) {
  return region === 'ground'
    ? { id: 'aim.heavy', name: '重击', method: '锤入黑岩' }
    : { id: 'aim.reflux', name: '回流', method: '引火回炉' }
}
const imperialBlade: RoadEvent = {
  id: 'imperial-blade',
  timing: 'growth',
  once: 'imperial-blade',
  rare: true,
  offer(ctx) {
    const { current, region, camp } = ctx
    if (camp || !['ground', 'fire'].includes(region)) return
    const other = region === 'ground' ? 'fire' : 'ground'
    if (current.run.path!.includes(other)) return
    const [rough] = upgrade(ctx)
    const forge = other === 'fire' ? '火幻的熔炉' : '地月的锻台'
    const finish = bladeFinish(other)
    return {
      title: '帝王之剑 · 第一块矿料',
      text:
        '工匠拿小锤敲了敲接缝。「整块带去' +
        forge +
        '，正好能合一炉。' +
        (rough ? '要是现在就用，我只能顺着这道缝打。' : '') +
        '」',
      options: [
        {
          key: 'take',
          label: '保留整块矿料',
          detail: '抵达' + forge + '后为适用招式选择火种或' + finish.name,
          apply: c => ({
            ...c,
            run: { ...c.run, spentInvites: [...(c.run.spentInvites ?? []), bladeMaterial + '/' + other] },
          }),
        },
        ...(rough
          ? [
              {
                ...rough,
                key: 'rough',
                label: '当场粗锻 · ' + rough.label,
                detail: rough.detail + ' · 消耗矿料，放弃合炉',
              },
            ]
          : []),
        pass,
      ],
    }
  },
}
const finishBlade: RoadEvent = {
  id: 'imperial-blade-finish',
  once: 'imperial-blade-finish',
  milestone: run => !!run.spentInvites?.includes(bladeMaterial + '/' + run.path?.at(-1)),
  offer({ camp, current, region, content }) {
    if (camp || !current.run.spentInvites?.includes(bladeMaterial + '/' + region)) return
    if (current.run.wins <= breaks[2]) return
    const finish = bladeFinish(region)
    const options: EventOption[] = []
    for (const [key, id, method] of [
      ['forge', 'aim.spark', '淬出火种'],
      ['temper', finish.id, finish.method],
    ]) {
      const gem = content.rewards.items.find(item => item.id === id)
      if (!gem) continue
      const moves = gem
        .targets(current.run)
        .filter(t => !gem.offerWhen || gem.offerWhen(t))
        .map((target, i): EventOption => {
          const [owner, skill] = target.split('/')
          return {
            key: key + '-' + i,
            rewardId: gem.id,
            label: current.run.team.find(m => m.id === owner)!.name + ' · ' + gem.title,
            skill,
            detail: gem.detail,
            apply: c => gem.apply(c, target, content.rewards.benefits(c.run)),
          }
        })
      if (moves.length === 1) options.push(moves[0])
      else if (moves.length)
        options.push(page(key, method, '工匠提起锤子。「只够打一招。给谁？」', [...moves, pass], gem.detail))
    }
    if (!options.length) return
    return {
      title: '帝王之剑 · 合炉',
      text:
        region === 'ground'
          ? '从火幻带来的烈火黑岩还烫着手。工匠在锻台上排开两把锤子，一轻一重。'
          : '地月的矿料在炉里裂开一道细缝。火苗钻进去，又从剑柄处冒了出来。',
      options: [...options, pass],
    }
  },
}

const yiteOrigin = '乌黑矿坑 · 伊特身世之谜'
const yiteTrail: RoadEvent = {
  id: 'yite-trail',
  timing: 'growth',
  once: 'yite-trail',
  rare: true,
  recruits: [{ species: 'pet_yite', source: yiteOrigin }],
  offer(ctx) {
    const { current, content, camp, region } = ctx
    const family = content.forSpecies('pet_yite')
    if (camp || region !== 'ground' || !family) return
    const yites = current.run.team.filter(m => content.forSpecies(m.species) === family)
    const choices: EventOption[] = []
    if (!yites.length) choices.push(join(ctx, 'pet_yite', yiteOrigin, 'adopt', '邀请伊特同行'))
    for (const chip of content.rewards.items.filter(item => ['chip.pet_yite', 'chip.pet_anyite'].includes(item.id))) {
      for (const id of chip.targets(current.run)) {
        const member = yites.find(m => m.id === id)
        if (!member) continue
        choices.push({
          key: chip.id + '/' + id,
          rewardId: chip.id,
          label: member.name + ' · ' + chip.title,
          detail: chip.detail,
          apply: c => chip.apply(c, id, content.rewards.benefits(c.run), content),
        })
      }
    }
    const records: EventOption[] = [
      {
        key: 'collar',
        label: '摘下项圈，送伊特离开',
        detail: '登记伊特异闻 · 日后实验室可为适配队员找回初始形态',
        apply: c => remember(c, 'pet_yite', yiteMemory),
      },
    ]
    if (yites.length)
      records.unshift({
        key: 'keep',
        label: '让' + yites[0].name + '咬断项圈',
        detail: '保留现在的形态 · 下一战初怒 +30（不叠加）',
        apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
      })
    choices.push(
      page(
        'diamond',
        '沿碎钻追到地铁站',
        '暗伊特把项圈推过去。「跟哥哥回博士那儿去。」伊特往你身后缩了缩。「我不想再泡进那个大水缸了。醒来以后，连昨天都不记得。」',
        [...records, ...choices, pass],
        '听伊特说完，再决定去留',
      ),
    )
    return {
      title: '伊特身世之谜',
      speaker: 'pet_anyite',
      text: '皮皮格堵在矿坑口。「脸上抹了煤，我也认得你！」黑乎乎的伊特却捡起一颗碎钻。「这是我弟弟最喜欢的东西。他刚从这儿跑过去。」',
      options: [...choices, pass],
    }
  },
}

export const remainingEvents: readonly RoadEvent[] = [
  prophecy,
  prophecyArrival,
  determination,
  champions,
  dawn,
  bait,
  fish,
  imperialBlade,
  finishBlade,
  yiteTrail,
]

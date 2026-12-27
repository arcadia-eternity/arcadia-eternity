import { kaiyi } from '@arcadia-eternity/expedition-assets/battle/standard/kaiyi'
import { activePair, findPair } from '../run/pairs'
import { Element } from '@arcadia-eternity/const'
import { knows, page, scout } from './series'
import type { EventContext, EventOption, RoadEvent, Stage } from '../world/events'
import { breaks } from '../world/registry'
import { firstTrialChapter, schedule } from '../world/schedule'
import { guardianWarning } from './guardians'
import { getRecallChoices } from './memory'

function restoreHealth(member: string, amount: number): EventOption['apply'] {
  return c => ({
    ...c,
    run: { ...c.run, team: c.run.team.map(m => (m.id === member ? { ...m, hp: Math.min(1, m.hp + amount) } : m)) },
  })
}

function healing(label: string) {
  return ({ current }: EventContext): EventOption[] =>
    current.run.team
      .filter(m => m.hp < 1)
      .map(m => ({
        key: m.id,
        label: label + ' · ' + m.name,
        detail: m.hp === 0 ? '复活至 50% 体力' : '恢复一半最大体力',
        apply: restoreHealth(m.id, 0.5),
      }))
}
export function upgrade({ content, current, rng }: EventContext): EventOption[] {
  const { run } = current
  if (run.wins <= breaks[2]) return []
  for (const item of rng.shuffle(content.rewards.items.filter(i => i.gem && i.bind?.mode === 'choice'))) {
    const targets = item.targets(run).filter(t => !item.offerWhen || item.offerWhen(t))
    if (!targets.length) continue
    const owner = targets[rng.nextInt(0, targets.length - 1)].split('/')[0]
    const name = run.team.find(m => m.id === owner)!.name
    return targets
      .filter(t => t.startsWith(owner + '/'))
      .map((target, i) => ({
        key: 'upgrade-' + i,
        label: name + ' · ' + item.title,
        rewardId: item.id,
        skill: target.slice(owner.length + 1),
        detail: item.detail,
        apply: c => item.apply(c, target, content.rewards.benefits(c.run)),
      }))
  }
  return []
}
const hints: Record<string, string> = {
  grass: '长腿的稻草人把半册日志藏到背后。「哟呵呵呵，又来替我站岗啦？」',
  water: '洛水切开净化果实，水源之心露出了石阶。',
  fire: '麦铁花了四十九天打成的神壶不见了。炉灰里，壶盖还在响。',
  sand: '汪总管叫你去实验禁地找一本日记。「等等！下去记得开灯！」',
  ground: '吉吉举起地图，月光下，车辙旁浮出了一弯月纹。',
  ice: '冰沁神殿里，冰雕胸口那扇小门透出了光。',
  fly: '萨伯尔兵团捡到三根发光的羽毛，有一根逆风飞向空岛。',
  wind: '流离街的雷达上，瞳之门的钥匙亮了起来。',
  bug: '匹喏曹听见石像里有东西在响。是失散的蚀之珠！',
  shadow: '影月林里，你停下脚步。你的影子却又往前走了两步。',
  psychic: '梵拉请求你进入他的内心，找回昔日并肩作战的伙伴。',
}

// Adapted from EyeBeastPanel, ShiHunBeastPanel and QuestConfig trials
// 10170, 10177, 10197, 10190, 10201, 10230 and 10254.
const arrivals: Record<string, string> = {
  grass: '约瑟日志翻到了最后一页。目灵兽低下头。「你已经向我证明了你的内心。接下来，就是你的力量了！」',
  water: '清泉漫过最后一级石阶。月光落进水里，脉灵兽忽然挣开了洛水的手。',
  fire: '神壶里又传来麦铁的声音。「见到幻灵兽了吗？」你还没来得及答话，一只火爪按住了壶盖。',
  sand: '神月老大刚一落座，日记就被一爪按住了。「人到齐了。想听这段往事，先过我这关。」',
  ground: '第八块石板归位，石像的眼睛睁开了。吉吉收起地图，悄悄往你身后挪了一步。',
  ice: '冰雕上的裂纹一直延伸到脚下。沁灵兽挡在神殿前。「我答应过琳达，要守住这里。」',
  fly: '刚铎的战锤又响了一声。三根羽毛同时飞回翼灵兽的翅尖，它在云下冲你招了招翅膀。',
  wind: '钥匙转到底，流离街消失了。瞳之门后，一只眼睛正透过锁孔看你。',
  bug: '镜面合拢，蚀之珠映出蚀魂兽。你敲了敲镜面，里面也敲了两下。第三下，镜子碎了。',
  shadow:
    '「你一路上总在回头。是在找我吗？」潮水退去，一只精灵从你的影子里钻了出来。「影灵兽？唔……我和它共用一个灵魂。叫我引路者就好。」',
  psychic: '「小赛尔，帮我打败它！」梵拉的声音从背后传来。原魂兽身边，另一个梵拉也开了口。「快走！」',
}

const clues: Record<
  string,
  {
    title: string
    track: string
    alternative: (ctx: EventContext) => EventOption[]
    wait?: number
    price?: 15
  }
> = {
  grass: { title: '草目幻境 · 半册日志', track: '换回预言残页', alternative: () => [] },
  water: { title: '洛水的净化果实', track: '将净化果实投入泉眼', alternative: healing('分食果实') },
  fire: { title: '占卜婆婆 · 麦铁的神壶', track: '循火追踪 · 下一战初怒 −15', alternative: upgrade, price: 15 },
  sand: { title: '商队 · 汪总管的日记', track: '按行军路线跟上商队', alternative: upgrade },
  ground: { title: '两张残图', track: '循月纹开启迷穴', alternative: healing('沿车辙去补给站') },
  ice: { title: '冰封的神殿', track: '融化冰雕', alternative: healing('用热源疗伤') },
  fly: {
    title: '来自空岛的羽毛',
    track: '借风登岛',
    alternative: () => [
      {
        key: 'tailwind',
        label: '留下顺风',
        detail: '下一战首发速度 +1 级',
        apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
      },
    ],
  },
  wind: {
    title: '流离街雷达',
    track: '锁定钥匙，开启瞳之门',
    alternative: ({ chapter, current }) =>
      (current.run.scoutedUntil ?? 0) >= breaks[chapter + 1]
        ? []
        : [
            {
              key: 'radar',
              label: '扫描前路',
              detail: '查看本区余下野生遭遇',
              apply: c => scout(c, chapter),
            },
          ],
  },
  bug: { title: '树洞魔镜', track: '留下魔镜 · 两战后复原蚀之珠', alternative: healing('碎镜疗伤'), wait: 2 },
  shadow: {
    title: '影月林 · 引路者',
    track: '跟着影子去能源之潮',
    alternative: ({ current }) =>
      current.run.nextRage
        ? []
        : [
            {
              key: 'sever',
              label: '斩断影线',
              detail: '下一战初怒 +30 · 放弃追踪',
              apply: c => ({ ...c, run: { ...c.run, nextRage: 30 } }),
            },
          ],
  },
  psychic: {
    title: '超能广场 · 梵拉的请求',
    track: '进入内心世界',
    alternative: ({ current, content }) =>
      current.run.team
        .filter(m => getRecallChoices(content, current, m.id).length > 0)
        .map(m => ({
          key: m.id,
          label: '回忆蘑菇 · ' + m.name,
          rewardId: 'memory-mushroom',
          apply: c =>
            content.rewards
              .item('memory-mushroom')
              .apply(c, m.id, { ...content.rewards.benefits(c.run), extraRecall: 0 }, content),
        })),
  },
}
// LeiyiVSKaisa, 能源之潮. The guide shares the beast's soul and remembers the fight.
function shadowReunion(run: EventContext['current']['run']) {
  if (run.fusion?.species === kaiyi.species && activePair(run))
    return '引路者的声音忽然变了。「凯萨……还想要我的力量吗？」凯伊脚下的两道影子挨到了一起。「雷伊，上回打完这家伙，你说往后就交给我了。」「你不也说了同样的话？」「哈！这回谁也别想先倒下！」'
  if (findPair(run.team, kaiyi.partners))
    return '引路者一开口，竟是影灵兽的声音。「凯萨，还记得我许给你的力量吗？」凯萨攥紧了拳头。雷伊刚要上前，凯萨却先笑了。「这次用不着你来叫醒我了，雷伊。一起上！」'
}

function clue(region: string, def: (typeof clues)[string]): RoadEvent {
  return {
    id: 'trace-' + region,
    invitationText: region === 'shadow' ? shadowReunion : undefined,
    once: 'trace-' + region,
    contracts: true,
    trial: {
      region,
      hint: hints[region],
      wait: def.wait,
      previousInvite: region === 'shadow' ? 'invasion' : undefined,
    },
    offer(ctx) {
      const plan = ctx.current.run.trialPlan
      const scheduled = plan?.id === 'trace-' + region && plan.at === ctx.current.run.wins
      if (
        (ctx.chapter < firstTrialChapter && !scheduled) ||
        ctx.camp ||
        !ctx.current.run.contracts ||
        ctx.region !== region
      )
        return
      const site = ctx.world.region(region).trial
      if (!site) return
      const { run } = ctx.current
      const at = ctx.openSlots.find(n => n >= run.wins + (def.wait ?? 1))
      if (at === undefined || (def.wait && at !== run.wins + def.wait)) return
      const choices = def.alternative(ctx)
      const name = ctx.world.name(site.species)
      const warning = guardianWarning(site.species)
      const danger = '全队倒下则结束远征'
      const detail = [warning, danger].filter(Boolean).join(' · ')
      const notice = (battle: number) => '第 ' + (battle + 1) + ' 战前可谢绝 · ' + danger
      const stage: Stage = {
        at,
        title: region === 'shadow' ? '影灵兽的试炼' : name + '的试炼',
        detail: arrivals[region],
        acceptDetail: detail,
        location: site.location,
        roster: [site.species],
        optional: true,
        challenge: true,
        recruit: site.species,
      }
      const track: EventOption = {
        key: 'track',
        label: def.track,
        detail: notice(at),
        contract: { stages: [stage] },
        apply: c => (def.price ? { ...c, run: { ...c.run, nextRageCost: def.price } } : c),
      }
      if (region === 'ground' && knows(run, 'guide-favor')) {
        track.detail += ' · 吉吉侦察本区'
        track.apply = c => scout(c, ctx.chapter)
      }
      let text = hints[region]
      const decline: EventOption = { key: 'decline', label: '谢绝', apply: c => c }
      const wounded = run.team.filter(m => m.hp < 1).sort((a, b) => a.hp - b.hp)[0]
      if (region === 'grass') {
        text =
          '「哟呵呵呵！替我站了这么多回岗，今天就把主人留下的半册日志交给你。」夹页上画着一条近路，背面密密麻麻全是巡逻记号。'
        track.label = '沿近路去祭台'
        const later = ctx.openSlots.find(n => n > at)
        if (later !== undefined && (run.scoutedUntil ?? 0) < breaks[ctx.chapter + 1])
          choices.push({
            key: 'patrol',
            label: '先走巡逻线',
            detail: '侦察本区 · ' + notice(later),
            contract: { stages: [{ ...stage, at: later }] },
            apply: c => scout(c, ctx.chapter),
          })
      }
      if (region === 'fire') {
        text = '麦铁一把接过神壶。「四十九天才打出这么一把！你拿它烧水？」壶盖一跳，占卜婆婆教你的咒语从壶里传了出来。'
        const later = ctx.openSlots.find(n => n > at)
        if (later !== undefined && !run.nextRageCost)
          choices.unshift(
            page(
              'lid',
              '揭盖听占卜',
              '「火旺时，借你一口气。火熄时，循灰而去。」麦铁往炉子里瞧了一眼。「急着去就得拿自己的怒气添把火。」',
              [
                track,
                {
                  key: 'ash',
                  label: '等炉火熄灭，沿灰烬走',
                  detail: '不扣初怒 · ' + notice(later),
                  contract: { stages: [{ ...stage, at: later }] },
                  apply: c => c,
                },
                decline,
              ],
              choices.length ? '放弃本次改造' : undefined,
            ),
          )
      }
      if (region === 'fly') {
        text = '三根发光的羽毛排在掌心。萨伯尔兵团长摇摇头。「总督去帮刚铎修战锤了。咦，你把它们分开试试？」'
        if (ctx.openSlots[0] === run.wins && !run.tailwind)
          choices.push(
            page(
              'feathers',
              '松开手指',
              '两根羽毛追着战锤的敲击声飞远了。第三根逆着风悬在空中，脚下的云层裂开一道口子。',
              [
                {
                  ...track,
                  key: 'dive',
                  label: '随第三根羽毛跃下',
                  detail: '立即挑战 · 首发速度 +1 级 · ' + detail,
                  contract: { stages: [{ ...stage, at: run.wins, optional: false }] },
                  apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
                },
                track,
                ...choices,
                decline,
              ],
            ),
          )
      }
      if (region === 'psychic') {
        text = '梵拉按住胸口。「原魂兽曾和我并肩作战。进去以后，你要是听见我叫你离开……千万别听。」'
        if (!run.nextRageCost) {
          const memories = choices.flatMap((option): EventOption[] => {
            const member = run.team.find(m => m.id === option.key)!
            const echo = getRecallChoices(ctx.content, ctx.current, member.id).find(m =>
              member.forgotten?.includes(m.move),
            )
            if (!echo) return []
            return [
              {
                ...option,
                key: 'echo-' + member.id,
                skill: echo.move,
                label: member.name + ' · 回忆后进入内心世界',
                detail: '任选一招回忆 · 下一战初怒 −15 · ' + track.detail,
                contract: track.contract,
                apply: c => {
                  const next = option.apply(c)
                  return { ...next, run: { ...next.run, nextRageCost: 15 } }
                },
              },
            ]
          })
          if (memories.length)
            choices.unshift(
              page(
                'voice',
                '回应熟悉的招式声',
                '门后传来练招的声音。「这段记忆不是我的。」梵拉让开一步。「是你的伙伴把它带进来的。」',
                [...memories, track, decline],
              ),
            )
        }
      }
      if (region === 'ice') {
        const helper = run.team.find(
          m => m.hp > 0 && m.skills.some(id => ctx.content.index.getSkill(id).element === Element.Fire),
        )
        const guide = knows(run, 'ice-guide')
        text = '冰雕胸口封着一扇小门。热源刚靠近，门缝里就透出一线光。'
        if (guide || helper) {
          const who = guide ? '送信的向导' : helper!.name
          text += guide ? '向导举起你送他的热源。「这回用我的。」' : who + '的火焰也能融开门缝。'
          track.label = '请' + who + '破冰'
          if (wounded) {
            track.detail = wounded.name + (wounded.hp ? '恢复 25% 体力' : '复活至 25% 体力') + ' · ' + track.detail
            track.apply = restoreHealth(wounded.id, 0.25)
          }
        }
      }
      if (region === 'ground') {
        text = '吉吉把地图撕成两半。「月纹那半能开迷穴，车辙那半能找到补给站。你先挑，我拿剩下的！」'
        if (knows(run, 'guide-favor')) text += '他偷偷把沿途脚印也描在了月纹那半。'
        else if ((run.scoutedUntil ?? 0) < breaks[ctx.chapter + 1])
          choices.push({
            key: 'copy',
            label: '只拓下两张图上的脚印',
            detail: '侦察本区剩余野生遭遇 · 放弃迷穴和补给站',
            apply: c => scout(c, ctx.chapter),
          })
      }
      if (region === 'sand') {
        text =
          '汪总管的日记停在出发前一晚。' +
          (choices.length ? '末页夹着一张改造图纸，背面画着商队的行军路线。' : '末页画着商队的行军路线。')
        const later = ctx.openSlots.find(n => n > at)
        if (later !== undefined) {
          const delay: EventOption = {
            ...track,
            key: 'late',
            label: '跟下一班驼队',
            detail: notice(later),
            contract: { stages: [{ ...stage, at: later }] },
          }
          choices.push(
            page(
              'diary',
              '查阅驼队班次',
              '「头班驼队走得急。没准备好就等下一班。」',
              [track, delay, decline],
              choices.length ? '放弃本次改造' : undefined,
            ),
          )
        }
      }
      if (region === 'water') {
        text = '洛水把果实切开一道小口。汁液滴进泉眼，水底的石阶露出了一级。「整颗放下去，就能看见路了。」'
        if (wounded && !run.nextRageCost)
          choices.push({
            ...track,
            key: 'wade',
            label: '分一口给' + wounded.name + '，涉水探路',
            detail: (wounded.hp ? '恢复 25% 体力' : '复活至 25% 体力') + ' · 下一战初怒 −15 · ' + track.detail,
            contract: { stages: [{ ...stage, detail: '水还没退，你摸到了最后一级石阶。脉灵兽从水下冲了上来。' }] },
            apply(c) {
              const next = restoreHealth(wounded.id, 0.25)(c)
              return { ...next, run: { ...next.run, nextRageCost: 15 } }
            },
          })
      }
      if (region === 'shadow') {
        text = '「怎么不走了？」你的影子回过头。一枚细小的倒钩从它脚下浮了出来。林子深处传来潮声。'
      }
      if (region === 'shadow' && run.fusion?.species === kaiyi.species && activePair(run)) {
        text = '凯伊停在林边，地上却映出两道影子。倒钩刚碰上其中一道，另一道就沿着影线追向了能源之潮。'
        track.label = '雷鸣炎破斩 · 斩断影钩并追踪'
        track.detail = (run.nextRage ? '保留初怒加成' : '下一战初怒 +30') + ' · ' + notice(at)
        track.apply = c => ({ ...c, run: { ...c.run, nextRage: 30 } })
        choices.length = 0
      }
      if (region === 'wind') {
        text = '时间的齿轮咬住空间的轮轴，雷达上的光点停了。钥匙在屏幕上转了半圈，整条流离街都眨了一下眼。'
      }
      if (region === 'bug') {
        text = '镜子裂成两半。一半照着你，一半照着树洞深处。两片往一起凑，裂缝里就渗出一滴药露。'
        const later = ctx.openSlots.find(n => n > at)
        if (!run.tailwind && later !== undefined)
          choices.push({
            ...track,
            key: 'reflect',
            label: '把镜面对准队伍，借出倒影',
            detail: '下一战首发速度 +1 级 · ' + notice(later),
            contract: {
              stages: [{ ...stage, at: later, detail: '倒影比你先一步跑出树洞，身后跟着' + name + '。' }],
            },
            apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
          })
      }
      return {
        speaker: ['ice', 'wind', 'bug'].includes(region) ? site.species : undefined,
        title: def.title,
        text,
        options: [track, ...choices, decline],
      }
    },
  }
}

// Original-client PetConfig dictionary entries 322–340 and 215/219/221/225.
const encounters: Record<string, string> = {
  欲望回廊: '莫利亚伸出手。「钥匙给我。」你后退一步。他笑了。「还有你脚下那道影子。」',
  暴食回廊: '布里米亚舔干净最后一只盘子，鼻子动了动。「你背包里藏了什么？」',
  贪婪回廊: '伊莉塔对约瑟之钥看都没看一眼。「我要的是能让它转动的力量。」',
  虚弱大厅: '大厅里有人在求救。你刚要回头，泰瑞纳斯拦住了你。「走你的路。别人都是这么做的。」',
  狂暴回廊: '钥匙在锁眼里卡了一下。门从里面被一脚踹开。「谁敢让本王子等这么久！」',
  妒忌回廊: '汉尼拔盯着你身边的精灵。「等你有了新伙伴，还会带它出来吗？」',
  傲慢大厅: '伊利丹端详着镜中那副陌生的身躯。「你也觉得，我该向他低头？」',
  微光湖畔: '「艾丽希斯！」湖心的光停了下来。「好久了……那是我的名字吗？」',
  脉流之瀑: '一缕黑水撞上结界，散成了清亮的水珠。耐普图隆没有放你过去。',
  纠结之藤: '埃鲁达克伸手拨开藤蔓。另一只手却猛地攥紧，把路重新封死了。',
  冰晶魔域: '你跟着歌声哼了一句。卡特琳娜停了下来。「冰沁的人还记得这首歌？」',
}

const sinWarnings: Record<string, string> = {
  欲望回廊: '获得影子时回血',
  暴食回廊: '造成伤害不足 100 点时回血',
  贪婪回廊: '降低普通系命中',
  虚弱大厅: '攻击被弱化的目标可回血',
  狂暴回廊: '我方使用属性技能会给对手回怒',
  妒忌回廊: '强化落后时减伤',
  傲慢大厅: '强化领先时减伤',
}
const purgatory: RoadEvent = {
  id: 'purgatory-invitation',
  timing: 'legend',
  group: 'challenge',
  contracts: true,
  once: 'seven-sins',
  reward(c, _index, stage) {
    if (stage.title !== '暗黑魔盒') return c
    return {
      ...c,
      profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
    }
  },
  rare: true,
  offer({ world, camp, current, region, openSlots, rng }) {
    const { run } = current
    if (!run.contracts || camp || openSlots[0] !== run.wins) return
    const sins = world.spec.invitations.filter(s => Object.hasOwn(sinWarnings, s.location))
    if (!sins.length) return
    const site = sins[rng.nextInt(0, sins.length - 1)]
    const stop = schedule(world, run, run.path!)[0]
    const recruit = world.form(site.species, stop.level)
    const title = world.name(site.species)
    const detail = site.location + ' · ' + sinWarnings[site.location]
    const stage: Stage = {
      at: run.wins,
      title,
      detail,
      location: site.location,
      roster: [site.species],
      recruit,
      challenge: true,
    }
    const dark = region === 'ground' ? world.spec.stories.find(story => story.id === 'satan')?.rare[0] : undefined
    const box: EventOption[] = dark
      ? [
          {
            key: 'box',
            label: '打开暗黑魔盒',
            detail: '立即对战',
            apply: c => c,
            contract: {
              stages: [
                {
                  at: run.wins,
                  title: '暗黑魔盒',
                  location: '地下黑市',
                  detail: '暗黑魔盒',
                  roster: [dark.species],
                },
              ],
            },
          },
        ]
      : []
    return {
      speaker: site.species,
      title: region === 'ground' ? '地月 · 炼狱入口' : '约瑟之钥',
      text: encounters[site.location] ?? detail,
      options: [
        { key: 'accept', label: '使用约瑟之钥 · 挑战' + title, detail, contract: { stages: [stage] }, apply: c => c },
        ...box,
        { key: 'decline', label: '谢绝', apply: c => c },
      ],
    }
  },
}
// An optional encounter with one Energy Tree keeper. It never removes that
// guardian from the scripted four-member gate on the Joseph route.
const keeper: RoadEvent = {
  id: 'tree-keeper',
  timing: 'legend',
  group: 'challenge',
  once: 'tree-keeper',
  rare: true,
  offer({ world, camp, current, openSlots, rng }) {
    if (!current.run.contracts || camp || !openSlots.length) return
    const sites = world.spec.invitations.filter(s => !Object.hasOwn(sinWarnings, s.location))
    if (!sites.length) return
    const site = sites[rng.nextInt(0, sites.length - 1)]
    const name = world.name(site.species)
    const detail = site.location
    return {
      title: '能源之树的邀约',
      speaker: site.species,
      text: encounters[site.location] ?? detail,
      options: [
        {
          key: 'accept',
          detail,
          label: '挑战' + name,
          apply: c => c,
          contract: {
            stages: [
              {
                at: openSlots[0],
                title: name,
                detail,
                location: site.location,
                challenge: true,
                roster: [site.species],
                recruit: site.species,
              },
            ],
          },
        },
        { key: 'decline', label: '谢绝', apply: c => c },
      ],
    }
  },
}
export const challengeEvents: RoadEvent[] = [
  ...Object.entries(clues).map(([region, def]) => clue(region, def)),
  purgatory,
  keeper,
]

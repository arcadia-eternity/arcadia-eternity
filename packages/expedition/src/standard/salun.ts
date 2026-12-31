import { reserve, reservedStop } from '../world/contracts'
import { encounterFor } from '../world/roster'
import type { EventOption, RoadEvent, Stage } from '../world/events'
import type { Journey, Run } from '../run/state'
import { accept, pass, storySlots } from './expeditions'
import { join } from './growthEvents'
import { knows, note, page, reply, scout } from './series'
import { rally, tailwind } from '../modifiers/definitions'
import { chapterFor } from '../world/schedule'

const diversion = { continueOnDefeat: true, defeatNotice: '队伍撤回原路，体力恢复至战前状态' }

function coins(c: Journey, gain: number) {
  return { ...c, run: { ...c.run, coins: c.run.coins + gain } }
}

function defeatedOfficer(c: Journey) {
  if (officerDue(c.run) !== undefined || c.run.seenEvents?.includes('officer-return')) return c
  return note(c, 'officer/' + (c.run.wins + 2))
}

function officerDue(run: Run) {
  const flag = run.storyFlags?.find(f => f.startsWith('officer/'))
  return flag ? Number(flag.slice('officer/'.length)) : undefined
}

function discardUniform(c: Journey) {
  return { ...c, run: { ...c.run, storyFlags: c.run.storyFlags?.filter(f => f !== 'uniform') } }
}

// Every branch owns its opposing team. Rescued guests and challengers are
// deliberately separate, including when their species happen to match.
const grass: RoadEvent = {
  id: 'grass-defense',
  battle: (_, stage) => (stage.optional || stage.objective ? diversion : undefined),
  reward: (c, step, stage) => (step === 0 && stage.recruit === 'pet_fengyong' ? defeatedOfficer(c) : c),
  timing: 'adventure',
  milestone: run => !!knows(run, 'uniform') && run.path?.at(-1) === 'grass',
  replacesWild: true,
  recruits: [
    { species: 'pet_dayandujiao', source: '信奉广场 · 守卫广场' },
    { species: 'pet_fengyong', source: '信奉广场 · 草系保卫战' },
    { species: 'pet_qingfeng', source: '碧玉森林 · 追击巴卢特' },
  ],
  offer(ctx) {
    const { camp, region } = ctx
    const openSlots = storySlots(ctx)
    if (camp || region !== 'grass' || !openSlots.length) return
    const stages: Stage[] = [
      {
        at: openSlots[0],
        title: '萨伦帝国士官',
        location: '信奉广场',
        roster: ['pet_zhongjiadujiao'],
        recruit: 'pet_fengyong',
        detail: '迎战重甲独角，落败将结束远征',
      },
    ]
    if (openSlots.length > 1)
      stages.push({
        at: openSlots[1],
        title: '巴卢特',
        location: '碧玉森林',
        optional: true,
        roster: ['pet_qingfeng'],
        recruit: 'pet_qingfeng',
        detail:
          '林子里响起了拖链声。巴卢特一把攥住青蜂的锁链。「连辆囚车都看不住！……又是你们？好啊，让你们见识见识我的青蜂！」',
        acceptDetail: '迎战青蜂，落败仍可继续',
      })
    const uniform: EventOption[] = []
    if (knows(ctx.current.run, 'uniform')) {
      const release = join(ctx, 'pet_fengyong', '信奉广场 · 囚车', 'free', '穿上制服，改写名册')
      uniform.push(
        reply(
          {
            ...release,
            detail: '消耗制服',
            apply(c) {
              return discardUniform(release.apply(c))
            },
          },
          '巴蒂在名册上添了两个字。「空车。」卫兵看了看车厢，又看了看名册，赶紧把蜂蛹抱了下来。「这下对了。」',
        ),
      )
    }
    return {
      title: '草系保卫战',
      text: '安德烈拄着折断的长矛。「碧玉森林失守了。再退，可就是咱们的家了。」\n一辆囚车从林子里驶出来。多罗朝车底敲了三下，车里也回了三下。\n笃。第四下，来自车头。拉车的青蜂脚上也锁着铁链。',
      options: [
        accept('rescue', '截住士官的囚车', ...stages),
        accept('guard', '守住广场，掩护居民撤离', {
          at: openSlots[0],
          title: '萨伦帝国卫兵',
          location: '信奉广场',
          roster: ['pet_zhongjiadujiao', 'pet_zhongjiadujiao'],
          objective: { kind: 'retreat', turns: 3 },
          detail: '撑过 3 回合或取胜，落败仍可继续',
          recruit: 'pet_dayandujiao',
        }),
        ...uniform,
        reply(
          {
            key: 'pass',
            label: '跟车找到岗哨',
            detail: '侦察本区',
            apply: (c: Journey) => note(scout(c, ctx.chapter), 'convoy'),
          },
          '囚车每过一道岗，押车的士兵就在车帮上添一道粉笔印。巴蒂把沿途的记号和岗哨一一画在了地图上。',
        ),
      ],
    }
  },
}

const water: RoadEvent = {
  id: 'water-source',
  battle: (_, stage) => (stage.recruit === 'pet_azi' ? diversion : undefined),
  reward(c, _, stage) {
    if (stage.recruit === 'pet_xiaoba') return defeatedOfficer(c)
    return stage.objective?.kind === 'limit' ? coins(c, 200) : c
  },
  timing: 'adventure',
  recruits: [
    { species: 'pet_xiaoba', source: '水源之心 · 萨伦士官' },
    { species: 'pet_azi', source: '水源之心 · 缇娜' },
  ],
  offer({ camp, region, openSlots, current, content, world }) {
    if (camp || region !== 'water' || !openSlots.length) return
    const stop = { at: openSlots[0], location: '水源之心' }
    return {
      title: '重夺水源之心',
      text:
        '缇娜用鞭梢挑起闸门的插销，又轻轻放了回去。「河口有我的士官守着。想让本女王开闸？跟紫电比一场，赢了我就放水。」\n多罗：「先说好，是放河里的水啊！」\n缇娜一笑，拨动了钟摆。「比谁快，还是比谁站得稳？随你挑。」' +
        (knows(current.run, 'convoy') ? '你认出了押运记号。两路岗哨的位置一清二楚。' : ''),
      options: [
        accept('mouth', '绕到河口，夺下闸门', {
          ...stop,
          title: '萨伦帝国士官',
          roster: ['pet_batu'],
          recruit: 'pet_xiaoba',
          detail: '迎战巴图，落败将结束远征',
        }),
        accept('upstream', '和缇娜正面对决', {
          ...stop,
          title: '缇娜',
          roster: ['pet_zidian'],
          recruit: 'pet_azi',
          detail: '迎战紫电，落败仍可继续',
        }),
        accept('bell', '抢在钟响前击败紫电', {
          ...stop,
          title: '缇娜',
          roster: ['pet_zidian'],
          recruit: 'pet_azi',
          objective: { kind: 'limit', turns: 5 },
          detail: '5 回合内取胜加奖 200 赛尔豆，超时无招募，落败仍可继续',
        }),
        accept('tide', '顶住紫电的攻势', {
          ...stop,
          title: '缇娜',
          roster: ['pet_zidian'],
          recruit: 'pet_azi',
          objective: { kind: 'retreat', turns: 4 },
          detail: '撑过 4 回合或取胜，落败仍可继续',
        }),
        pass,
      ].map((o: EventOption) => {
        const run = current.run
        if (!knows(run, 'convoy') || !o.contract || openSlots[0] !== run.wins) return o
        const contract = reserve(run, 'water-source', o.key, o.contract)
        const stop = reservedStop(world, { ...run, contract })!
        const enemy = encounterFor(content, run, stop).enemies[0]
        return { ...o, detail: o.detail + ' · 已探明首个招式', skill: enemy.skills[0] }
      }),
    }
  },
}

// Only a victory records the grudge. Wait for a free wild battle, never reserve
// a later region or displace an existing pursuit, trial or trainer.
function rematch(run: Run) {
  const due = officerDue(run)
  return (
    due !== undefined &&
    run.wins >= due &&
    run.wins < 56 &&
    chapterFor(run.wins) >= 2 &&
    !run.contract &&
    !run.trialBooking
  )
}

const officer: RoadEvent = {
  id: 'officer-return',
  once: 'officer-return',
  group: 'challenge',
  milestone: rematch,
  replacesWild: true,
  recruits: [{ species: 'pet_xiluo', source: '我最厉害的精灵 · 击败戴瘪头盔的士官' }],
  battle: () => ({
    ...diversion,
    lead: { emblem: 'mark_emblem_daodan' },
    loadout(enemy, _, index) {
      const kit = [
        'skill_salunjunhuo',
        'skill_anjindanshe',
        'skill_guanxinglianshe',
        'skill_jujisandan',
        'skill_yazhisaoshe',
        'skill_mojiehebaodan',
      ]
      const moves = index.getSpecies(enemy.species).learnable_skills
      return kit.filter(id => moves.some(m => m.skill_id === id && !m.hidden && m.level <= enemy.level))
    },
  }),
  offer({ current: { run }, content, camp, openSlots }) {
    if (camp || !rematch(run) || openSlots[0] !== run.wins || !content.forSpecies('pet_xiluo')) return
    return {
      title: '我最厉害的精灵',
      speaker: 'pet_wuzhuangxiluo',
      text: '「总算追上你们了！」戴着瘪头盔的士官气喘吁吁地拦住去路。\n多罗：「你谁呀？」\n「我说过，下次一定带上我最厉害的精灵！高级士官才能领到的武装昔洛，我可是打了三次报告才……」\n巴蒂：「原来是借的。」\n「少废话！武装昔洛，开火！」',
      options: [
        accept('fight', '再和他打一场', {
          at: run.wins,
          title: '萨伦帝国士官',
          location: '帝国临时哨所',
          roster: ['pet_wuzhuangxiluo'],
          recruit: 'pet_xiluo',
          detail: '迎战武装昔洛，落败仍可继续',
        }),
        pass,
      ],
    }
  },
}

const stranded: RoadEvent = {
  id: 'frozen-sentry',
  timing: 'meeting',
  offer({ region, chapter, camp, current: { run } }) {
    if (camp || region !== 'ice') return
    return {
      title: '没有收到的撤退通知',
      text: '冰层里传来微弱的求救声。多罗刨开最后一层冰，露出一顶萨伦头盔。\n「……还能冻回去吗？」\n小兵抱着早就没电的通讯器。「他们叫我守在这儿。撤退的时候，会有人通知我的。」',
      options: [
        page(
          'radio',
          '替他接通通讯器',
          '「这里是冰之谷哨所。请问……还有人吗？」\n通讯器里只有沙沙声。巴蒂把贴着自己名字的备用电池留给了他。',
          [
            reply(
              {
                key: 'help',
                label: '送他下山',
                detail: '花费 100 赛尔豆，下一战首发速度 +1 级',
                disabled: run.coins < 100,
                apply: c => note(tailwind.grant(coins(c, -100)), 'sentry-helped'),
              },
              '到了山脚，小兵把通讯器调到你们的频道。「下回要是换了岗，我先通知你们。」',
            ),
            reply(
              { key: 'home', label: '给他指条回家的路', apply: c => c },
              '小兵朝山下走了几步，又跑回来，在雪地上给你们画出一条避开冰窟的路。',
            ),
          ],
        ),
        reply(
          { key: 'ask', label: '问清驻军的位置', detail: '侦察本区', apply: c => scout(c, chapter) },
          '小兵在雪上画了几个圈，又用手套抹掉最远的一个。「这儿就我一个。现在也撤了。」',
        ),
        ...(!knows(run, 'uniform')
          ? [
              reply(
                { key: 'coat', label: '拿便服换他的军装', apply: (c: Journey) => note(c, 'uniform') },
                '小兵把军装叠好。多罗替他翻起便服的领子。「这回可别再等人来叫你啦。」',
              ),
            ]
          : []),
      ],
    }
  },
}

function infiltration(run: Run, apply: (c: Journey) => Journey, text: string): EventOption[] {
  if (knows(run, 'sentry-helped'))
    return [
      page('sentry', '朝眼熟的哨兵点点头', '「左边，走左边。」哨兵目不斜视。腰间的通讯器上还贴着巴蒂的名字。', [
        reply({ key: 'left', label: '从左边过去', apply }, text),
      ]),
    ]
  if (knows(run, 'uniform'))
    return [
      reply({ key: 'disguise', label: '换上帝国军装', detail: '消耗制服', apply: c => apply(discardUniform(c)) }, text),
    ]
  return []
}

const checkpoint: RoadEvent = {
  id: 'salun-checkpoint',
  timing: 'adventure',
  offer({ camp, region, openSlots, current: { run }, chapter }) {
    if (camp || openSlots[0] !== run.wins || ['grass', 'water', 'sand'].includes(region)) return
    const known = officerDue(run) !== undefined || run.seenEvents?.includes('officer-return')
    return {
      title: '帝国临时检查站',
      text: known
        ? '那顶瘪头盔刚从岗亭后露出来，多罗就捂住了自己的嘴。士官眯起眼睛。「咱们是不是在哪儿见过？」'
        : '「姓名！所属部队！来这里干什么！」\n多罗挺直了腰板。「多罗，第七小分队，来消灭萨伦帝国！」\n巴蒂慢慢捂住了脸。',
      options: [
        ...infiltration(
          run,
          c => note(scout(c, chapter), 'convoy'),
          '岗亭背面贴着押运路线图。巴蒂刚抄完，身后就传来一声「换岗！」你们跟着交班的队伍出了检查站。',
        ),
        ...(!known
          ? [
              accept('fight', '闯过岗哨', {
                at: run.wins,
                title: '萨伦帝国士官',
                location: '帝国临时哨所',
                roster: ['pet_batu'],
                recruit: 'pet_xiaoba',
                detail: '迎战巴图，落败将结束远征',
              }),
            ]
          : []),
        page(
          'talk',
          '让巴蒂解释',
          known
            ? '巴蒂：「您看错了吧？上次见我们那位长官，头盔是圆的。」\n士官一把合上登记册。「我这顶本来也是圆的！……走后山！别挡着我办公！」'
            : '「长官，他是来演习的假想敌。您看，连台词都只会背一句。」\n士官翻了翻登记册。「假想敌？那你们走后山，正门是留给真敌人的。」',
          [
            reply(
              { key: 'detour', label: '翻过后山', detail: '侦察本区', apply: c => scout(c, chapter) },
              '后山的岗亭里连个人影也没有。巴蒂趴在山脊上，把沿路的岗哨挨个标了出来。',
            ),
            reply(
              {
                key: 'map',
                label: '顺走一份换岗表',
                detail: '下一战首发速度 +1 级',
                apply: c => note(tailwind.grant(c), 'convoy'),
              },
              '多罗展开换岗表。「咦？后山的岗哨怎么是空的？」巴蒂：「嘘，快趁他还没想起来。」',
            ),
          ],
        ),
        pass,
      ],
    }
  },
  recruits: [{ species: 'pet_xiaoba', source: '帝国临时检查站 · 闯过岗哨' }],
  reward: defeatedOfficer,
}

const factory: RoadEvent = {
  id: 'salun-factory',
  timing: 'localAdventure',
  recruits: [{ species: 'pet_zhongjiadujiao', source: '帝国军工厂 · 培养舱' }],
  offer(ctx) {
    const {
      region,
      camp,
      current: { run },
      openSlots,
    } = ctx
    if (camp || region !== 'psychic' || openSlots[0] !== run.wins) return
    const rescue = join(ctx, 'pet_zhongjiadujiao', '帝国军工厂 · 培养舱', 'release', '打开培养舱', '帝国军工厂')
    const fight = accept('switch', '冲过去拉下总闸', {
      at: openSlots[0],
      location: '帝国军工厂',
      title: '军工厂卫兵',
      roster: ['pet_zhongjiadujiao', 'pet_batu'],
      recruit: 'pet_zhongjiadujiao',
      detail: '迎战重甲独角和巴图，落败将结束远征',
    })
    return {
      title: '帝国军工厂',
      speaker: 'pet_zhongjiadujiao',
      text: '「重甲独角，服从性测试。第七十三次，失败。第七十四次……」\n多罗拔掉了播音器的电线。玻璃后面，一只重甲独角还在用角顶着舱门。\n走廊里一声口哨，它忽然安静下来。两名卫兵守在总闸旁。控制台上，下一轮测试的倒计时已经开始。',
      options: [
        ...infiltration(
          run,
          rescue.apply,
          '多罗学着刚才的调子吹了声口哨。重甲独角停下撞门的动作，你趁机拨开搭扣。它走了两步，用角轻轻碰了碰多罗，等他把曲子吹完。',
        ),
        fight,
        page(
          'data',
          '查看实验记录',
          '每页记录都附着一段口哨的录音。最后一行是手写的。「实验体还认得原来的主人。听到口哨就会停下。须重做。」',
          [
            reply(
              { key: 'copy', label: '带走记录，交给伊娃', detail: '下一战初怒 +30', apply: c => rally.grant(c) },
              '伊娃把两段录音叠在一起。「你听，每次哨声一停，它就用角把同一支曲子敲一遍。它还记得。」',
            ),
            fight,
          ],
        ),
      ],
    }
  },
}

const alliance: RoadEvent = {
  id: 'anti-salun',
  timing: 'localAdventure',
  battle: () => diversion,
  offer({ region, camp, current: { run }, openSlots }) {
    if (camp || region !== 'psychic' || openSlots[0] !== run.wins) return
    const intel = knows(run, 'convoy')
    return {
      title: '反萨联盟',
      text:
        '「小赛尔，别回头。跟着我的那个侦察兵，还没发现提尔。」\n反萨联盟的里格队长蹲在摊前，装作挑水果。顺着他的目光，你看见提尔正在撬广场上的一块石板。\n「萨伦切割能量水晶时，碎片就掉在这附近。我们得把它们一块块找回来，才能补上缺口。」\n街口响起了军靴声。里格起身挡在你前面。「你们从密道走。我去把他们引开。」' +
        (intel ? '你听出了换岗的暗号。再过一会儿，广场上就只剩一班卫兵了。' : ''),
      options: [
        accept('cover', '守住街口，掩护提尔', {
          at: run.wins,
          title: '帝国追兵',
          location: '超能广场',
          roster: ['pet_zidian', 'pet_zhongjiadujiao'],
          objective: { kind: 'retreat', turns: intel ? 2 : 4 },
          detail: '撑过 ' + (intel ? 2 : 4) + ' 回合或取胜，落败仍可继续',
        }),
        reply(
          {
            key: 'scatter',
            label: '和里格分头引开追兵',
            detail: '下一战首发速度 +1 级',
            apply: c => tailwind.grant(c),
          },
          '你们一左一右跑出广场。侦察兵追着里格拐进小巷，卫兵跟着多罗绕了三圈。等你们钻进密道，提尔已经等在里面了。「队长呢？」\n「在你后面。」里格喘着气说。「下次……咱们先说好，绕几圈。」',
        ),
      ],
    }
  },
  reward: c => note(coins(c, 300), 'convoy'),
}

export const salunEvents: readonly RoadEvent[] = [grass, water, stranded, checkpoint, officer, factory, alliance]

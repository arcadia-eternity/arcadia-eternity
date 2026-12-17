import { collect } from '../profile/profile'
import type { EventOption, EventContext, RoadEvent } from '../world/events'
import { breaks } from '../world/registry'
import { encounterFor } from '../world/roster'
import type { Member, Journey } from '../run/state'

function change(c: Journey, key: string, apply: (member: Member) => Member) {
  const team = c.run.team.map(m => (m.id === key ? apply(m) : m))
  return { ...c, run: { ...c.run, team } }
}
function share(
  { content, current, world, region }: EventContext,
  key: string,
  label: string,
  species: string,
): EventOption {
  const family = content.forSpecies(species)
  if (!family || family.finale) throw Error('Invalid event guest')
  const name = world.name(species)
  const level = Math.min(...current.run.team.map(m => m.level))
  const [guest] = encounterFor(content, current.run, {
    id: key,
    kind: 'wild',
    location: key,
    region,
    roster: [species],
    level,
  }).enemies
  return {
    key,
    label,
    detail: name + (current.run.team.length < 6 ? ' · 加入队伍' : ' · 送往收藏'),
    apply(c) {
      const profile = collect(
        content,
        c.profile,
        { family: family.id, ivs: guest.ivs, nature: guest.nature },
        'capture',
        world.region(region).name + ' · ' + label,
      )
      return { ...c, profile, run: { ...c.run, team: c.run.team.length < 6 ? [...c.run.team, guest] : c.run.team } }
    },
  }
}
function heal(ctx: EventContext, label: string): EventOption[] {
  return ctx.current.run.team
    .filter(m => m.hp > 0 && m.hp < 1)
    .map(m => ({
      key: 'heal-' + m.id,
      label: label + ' · ' + m.name,
      detail: Math.ceil(m.hp * 100) + '% → 100%',
      apply: c => change(c, m.id, m => ({ ...m, hp: 1 })),
    }))
}
const kitchen: RoadEvent = {
  id: 'kitchen',
  recruits: ['pet_binghutun', 'pet_nuoji'].map(species => ({ species, source: '草目 · 七味小厨' })),
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'grass') return
    return {
      title: '七味小厨',
      text: '灶台边有一串湿脚印，墙角传来鼾声。只剩一份食材。',
      weight: 8,
      options: [
        share(ctx, 'salad', '做冷盘', 'pet_binghutun'),
        share(ctx, 'cake', '烤饼', 'pet_nuoji'),
        ...heal(ctx, '煮汤'),
      ],
    }
  },
}
const sandBottle: RoadEvent = {
  id: 'sand-bottle',
  recruits: [{ species: 'pet_luboli', source: '沙爪 · 时沙之瓶的思念' }],
  offer(ctx) {
    const { world, content, current, region, camp } = ctx
    if (camp || region !== 'sand' || current.run.wins >= 40 || current.run.relics.hourglass) return
    const options: EventOption[] = [
      {
        key: 'keep',
        label: '留下时沙之瓶',
        detail: '提前锁品质 · 每区一次免费普通重抽',
        apply: c => ({
          ...c,
          run: { ...content.rewards.grantRelic(c.run, 'hourglass'), regionalReroll: { since: c.run.wins } },
        }),
      },
    ]
    const species = 'pet_luboli'
    const form = content.index.getSpecies(species)
    const name = world.name(species)
    for (const member of current.run.team) {
      if (member.species !== 'pet_lulu') continue
      options.push({
        key: member.id,
        label: '唤醒' + member.name,
        detail: '进化为' + name + ' · 消耗瓶中沙',
        apply: c =>
          change(c, member.id, m => ({
            ...m,
            species,
            name,
            ability: form.ability[0],
            emblem: m.emblem && form.emblem.includes(m.emblem) ? m.emblem : undefined,
          })),
      })
    }
    if (options.length === 1) options.push(share(ctx, 'guest', '唤醒路边的鲁鲁', species))
    return { title: '时沙之瓶的思念', text: '三八跑道线上，鲁鲁伸出手，指向兰德留下的那瓶沙。', weight: 8, options }
  },
}
const guardian: RoadEvent = {
  id: 'false-guardian',
  offer({ world, region }) {
    if (region !== 'grass') return
    const trial = world.region(region).trial
    return {
      title: '真假守护兽',
      text: '异蘑谷外，巨大的脚印旁落着一枚萨伦帝国的徽章。',
      weight: 8,
      options: [
        { key: 'patrol', label: '交给巡逻队', detail: '沿原路前进', apply: c => c },
        {
          key: 'track',
          label: '追到异蘑谷',
          detail: '可能遭遇一次伏击' + (trial ? ' · ' + world.name(trial.species) + '试炼保留' : ''),
          apply: c => c,
        },
      ],
    }
  },
  ambush({ world, stop, rng, choice }) {
    if (stop.region !== 'grass' || choice !== 'track' || rng.nextInt(0, 1) === 0) return
    const guards = rng.shuffle([...world.region(stop.region).common]).slice(0, 2)
    return { name: '萨伦帝国伏兵', location: '异蘑谷', roster: guards.map(g => world.form(g.species, stop.level)) }
  },
}
const bottle: RoadEvent = {
  id: 'bottle',
  recruits: [{ species: 'pet_ruike', source: '水脉 · 漩涡谷地的许愿瓶' }],
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'water') return
    return {
      title: '漩涡谷地的许愿瓶',
      text: '海图背面的涂鸦指向瑞克常去的钓点。',
      weight: 8,
      options: [share(ctx, 'buoy', '把瓶子系回浮标', 'pet_ruike')],
    }
  },
}
const contest: RoadEvent = {
  id: 'garden',
  recruits: [{ species: 'pet_bifu', source: '虫群 · 凤凰杯种植赛' }],
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'bug') return
    return {
      title: '凤凰杯种植赛',
      text: '碧芙衔着最后一枚果实，落在营地旁。',
      weight: 8,
      options: [
        share(ctx, 'fruit', '分给碧芙', 'pet_bifu'),
        {
          key: 'party',
          label: '全队分享',
          detail: '存活队员恢复 25% 体力',
          apply: c => ({
            ...c,
            run: { ...c.run, team: c.run.team.map(m => (m.hp ? { ...m, hp: Math.min(1, m.hp + 0.25) } : m)) },
          }),
        },
      ],
    }
  },
}
const forge: RoadEvent = {
  id: 'forge',
  offer({ content, current, camp, region, rng }) {
    if (camp) return
    const run = current.run
    const options: EventOption[] = []
    const gems = content.rewards.items.filter(i => i.gem && i.bind?.mode === 'single')
    for (const m of rng.shuffle([...run.team])) {
      const picks = rng.shuffle(
        gems.flatMap(g =>
          g
            .targets(run)
            .filter(t => t.startsWith(m.id + '/') && (!g.offerWhen || g.offerWhen(t)))
            .map(t => ({ g, t })),
        ),
      )
      if (!picks.length) continue
      const { g, t } = picks[0]
      options.push({
        key: m.id,
        label: m.name + ' · ' + g.title,
        detail: g.detail,
        skill: t.slice(m.id.length + 1),
        apply: c => g.apply(c, t, content.rewards.benefits(c.run)),
      })
      if (options.length === 2) break
    }
    return { title: region === 'wind' ? '风涡工房' : '流动工房', text: '缇姆从废料里拆出一枚还能用的零件。', options }
  },
}
const shelter: RoadEvent = {
  id: 'shelter',
  offer(ctx) {
    if (ctx.camp) return
    return { title: '林间泉眼', text: '泉眼里还剩一捧清水。', options: heal(ctx, '饮水') }
  },
}
function campEvent(branches: ReadonlyMap<string, string>): RoadEvent {
  return {
    id: 'camp',
    offer({ content, current, world, camp, chapter }) {
      if (!camp) return
      const { run } = current
      const options: EventOption[] = []
      const missed = run.missed
      if (content.companions.dream(run) && chapter < 5 && missed && missed.wins > breaks[chapter]) {
        options.push({
          key: 'dream',
          label: '入梦 · ' + world.name(missed.species),
          detail: '替换下一场普通野战',
          apply: c => ({
            ...c,
            run: { ...c.run, dream: { wins: run.wins, species: missed.species, source: missed.wins } },
          }),
        })
      }
      for (const m of run.team) {
        for (const [species, root] of branches) {
          if (root !== m.species || m.level < 16) continue
          const form = content.index.getSpecies(species)
          const name = world.name(species)
          options.push({
            key: m.id + '/' + species,
            label: m.name + ' → ' + name,
            apply: c =>
              change(c, m.id, p => ({
                ...p,
                species,
                name,
                ability: form.ability[0],
                emblem: p.emblem && form.emblem.includes(p.emblem) ? p.emblem : undefined,
              })),
          })
        }
      }
      const reward = content.rewards.item('emblem')
      for (const target of reward.targets(run)) {
        const [key, ...parts] = target.split('/')
        const m = run.team.find(m => m.id === key)!
        options.push({
          key: target,
          label: m.name + ' · ' + (m.emblem ? '更换纹章' : '装备纹章'),
          emblem: parts.join('/'),
          apply: c => reward.apply(c, target, content.rewards.benefits(c.run)),
        })
      }
      return { title: '篝火营地', text: '天亮前还能整备一次。', options }
    },
  }
}
export function standardEvents(branches: ReadonlyMap<string, string>): RoadEvent[] {
  return [kitchen, guardian, sandBottle, bottle, contest, forge, shelter, campEvent(branches)]
}

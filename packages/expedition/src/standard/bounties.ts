import { ELEMENT_MAP } from '@arcadia-eternity/const'
import { selectLoadout } from '../world/slots'
import { ordinaryMoves } from '../world/roster'
import { schedule } from '../world/schedule'
import { capacity } from '../profile/eggs'
import { createHatchery } from '../profile/hatchery'
import type { RoadEvent, Stage } from '../world/events'
import { accept, pass } from './expeditions'

const leads = [
  { region: 'water', species: 'pet_shuimofeima', location: '银脉山脊' },
  { region: 'water', species: 'pet_anke', location: '漩涡谷地' },
  { region: 'sand', species: 'pet_bengbengshu', location: '三八跑道线' },
  { region: 'wind', species: 'pet_aoluojier', location: '御风中枢' },
] as const

const bounty: RoadEvent = {
  id: 'bounty',
  rare: true,
  recruits: leads.map(l => ({ species: l.species, source: l.location + ' · 赏金猎人金' })),
  offer({ content, camp, world, region, rng, openSlots, current }) {
    if (camp || !openSlots.length) return
    const sighting = rng.shuffle(leads.filter(l => l.region === region))[0]
    if (!sighting) return
    const { species, location } = sighting
    const family = content.forSpecies(species)!
    const name = world.name(species)
    const stage: Stage = {
      at: openSlots[0],
      title: '发光的' + name,
      location,
      roster: [species],
      detail: '击败' + name + '，获得精元蛋 ×1',
    }
    const bonus = content.companions.benefits(current.run).bounty
    const options = []
    if (current.profile.eggs.length < capacity)
      options.push(
        accept('egg', '交付悬赏', {
          ...stage,
          detail: stage.detail + (bonus ? ' · 詹姆斯额外获得扭蛋券 ×1' : ''),
        }),
      )
    // The glow is a temporary sign that identifies the quarry. It never
    // changes the profile's shiny flag or bypasses a family trial.
    const hidden = [...rng.shuffle([...family.rare]), ...rng.shuffle([...family.common])].filter(
      id => !content.trial(id)?.exclusive,
    )
    const move = hidden.find(id => !current.profile.collection[family.id]?.hidden.includes(id)) ?? hidden[0]
    const run = { ...current.run, wins: stage.at }
    const level = schedule(world, run, run.path!)[0].level
    const pool = ordinaryMoves(content.index, species, level).reverse()
    const opener = pool.find(id => {
      const s = content.index.getSkill(id)
      return s.power > 0 && s.rage <= 20
    })
    const gift = move && selectLoadout(content.index, pool, opener ? [opener, move] : [move])
    options.push({
      ...accept('befriend', '放弃赏金', {
        ...stage,
        recruit: species,
        recruitHidden: move,
        recruitMoves: gift || undefined,
        detail: '战胜后招募' + name + (move ? ' · 解锁隐技' : ''),
      }),
      skill: move,
    })
    return {
      title: '赏金猎人金',
      text: location + '发现了发光的' + name + '。',
      weight: 4,
      options: [...options, pass],
    }
  },
  reward(c, _step, stage, content) {
    if (stage.recruit) return c
    const bonus = Number(content.companions.benefits(c.run).bounty)
    const tickets = { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 + bonus }
    const profile = { ...c.profile, tickets }
    // A bounty uses the ordinary move machine, including its pity counters.
    // Never overwrite a full incubator if new eggs arrived during the trip.
    return {
      ...c,
      profile:
        profile.eggs.length < capacity
          ? createHatchery(content).draw.execute(profile, ['moves', 'regular', 0])
          : profile,
    }
  },
}

const kirin: RoadEvent = {
  id: 'kirin',
  once: 'kirin',
  rare: true,
  recruits: [{ species: 'pet_yuandan', source: '赏金猎人营地 · 元蛋传奇' }],
  offer({ content, camp, openSlots, rng, current, world }) {
    if (camp || !openSlots.length) return
    const choices = [
      ...new Set(
        current.run.team.filter(m => m.hp > 0).flatMap(m => m.skills.map(id => content.index.getSkill(id).element)),
      ),
    ]
    const elements = rng.shuffle(choices).slice(0, 2)
    if (elements.length !== 2) return
    const names = elements.map(e => ELEMENT_MAP[e]?.name ?? e).join('、')
    const target = 'pet_bengbengshu'
    return {
      title: '元蛋传奇',
      text: '金的元蛋在两种不同的招式下闪过微光。',
      weight: 2,
      options: [
        accept('awaken', '唤醒元蛋', {
          at: openSlots[0],
          title: '金的考验',
          location: '赏金猎人营地',
          roster: [target],
          recruit: 'pet_yuandan',
          detail: '对战' + world.name(target) + '时用出' + names + '两种属性的招式，胜后招募元蛋',
          objective: { kind: 'elements', elements },
        }),
        pass,
      ],
    }
  },
}
export const bountyEvents: readonly RoadEvent[] = [bounty, kirin]

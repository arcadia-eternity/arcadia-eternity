import { it, expect, vi } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import {
  AttackTargetOpinion,
  type skillId,
  type baseSkillId,
  BattleMessageType,
  BattleStatus,
  Category,
  individualValueSpread,
  type PlayerSelection,
  type petId,
} from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds } from '@arcadia-eternity/data-pack-base/metadata'
import {
  addCapsules,
  battleInput,
  captureActionId,
  captureWindow,
  checkpointFor,
  collect,
  createMember,
  depart,
  enterBattle,
  journey,
  journeyBattleInput,
  marketWindow,
  observeBattle,
  registerExpedition,
  restore,
  skillTrials,
  standardCampaign,
  type Journey,
} from '../src'
import { diff } from 'jsondiffpatch'
import { observeEvidence } from '../src/run/evidence'
import { captureExtension } from '../src/run/combatCapture'
import { settleOriginalTrials, settleTrials } from '../src/profile/trials'
import { hiddenTiers, installedTrials, trialRules } from '../src/standard/trials'
import { trialCounters } from '../src/standard/trialCounters'
import { groups, config, data } from './base'

const source = captureExtension.extend(trialCounters.extend(data))
const index = createContentIndex(source, 'trials', {
  effectIds: [...officialEffectIds, ...trialCounters.effectIds, ...captureExtension.effectIds],
})
const catalog = createContentCatalog(
  source,
  index.revision,
  trialCounters.effects(captureExtension.effects(createCatalog)),
  ({ marks }) => ({
    nativeExports: createEffects({ sdk, marks, id: k => k }),
    actions: captureExtension.actions,
  }),
)
const branches = index.species.filter(s => s.id.endsWith('yite')).map(s => s.id)
const additions = [
  ['yite', branches],
  ['aka', ['pet_aka', 'pet_akanasi']],
  ['abao', ['pet_abao', 'pet_acai']],
  ['duoli', ['pet_duoli', 'pet_duopuli']],
  ['duomo', ['pet_duomo', 'pet_duomosang']],
  ['dayanzai', ['pet_dayanzai']],
  ['ailu', ['pet_ailu', 'pet_ailudake']],
  ['kate', ['pet_kate', 'pet_kateluo']],
  ['kaluo', ['pet_kaluo', 'pet_kaluote']],
  ['tete', ['pet_tete', 'pet_temi', 'pet_temiti']],
  ['yida', ['pet_yida', 'pet_yiluda']],
] as const
function allHidden(species: readonly string[]) {
  return species.flatMap(s =>
    index
      .getSpecies(s)
      .learnable_skills.filter(m => m.hidden)
      .map(m => m.skill_id),
  )
}
const families = [
  ...config.families.map(f =>
    ['maoguai', 'sadan'].includes(f.id)
      ? {
          ...f,
          ...hiddenTiers(index, allHidden([f.starter])),
        }
      : f,
  ),
  ...additions.map(([id, forms]) => ({
    ...config.families[1],
    id,
    starter: 'pet_' + id,
    ...hiddenTiers(index, allHidden(forms)),
  })),
]
const content = registerExpedition(
  index,
  groups.map((g: { id: string }) =>
    g.id === 'yite' ? { ...g, species: branches, branches: branches.filter(id => id !== 'pet_yite') } : g,
  ),
  { ...config, families },
  undefined,
  undefined,
  undefined,
  [],
  [],
  installedTrials(index),
)
const ivs = individualValueSpread(31)
const scope = { platform: 'lamp', account: 'trials' } as const
function start() {
  const c = standardCampaign(content, 'trial')
  for (const [family] of additions) c.profile = collect(content, c.profile, { family, ivs, nature: 'Hardy' }, 'capture')
  for (const family of ['maoguai', 'sadan'])
    c.profile = collect(content, c.profile, { family, ivs, nature: 'Hardy' }, 'capture')
  return depart(content, c, 'debits', [{ family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] }], {
    stories: ['satan'],
    budget: 10,
    level: 60,
  })
}
function fighter(species: string, skills: string[], id = species) {
  return createMember(content, id, { name: species, species, level: 60, ivs, nature: 'Hardy', skills })
}
const enemy = fighter('pet_fengyite', ['skill_tisu'], 'rival')
const trainer = { kind: 'trainer', id: 'trial', enemies: [enemy] } as const
function evidence(member: string, moves: string[], finisher?: string) {
  return {
    member,
    moves,
    defeats: Number(!!finisher),
    direct: finisher ? [finisher] : [],
    finisher,
    indirect: 0,
    shieldDamage: 0,
  }
}

it('classifies every released base hidden move without positional tiers or capture and hatch bypasses', () => {
  const all = new Set(allHidden(index.species.map(s => s.id)))
  const tiers = hiddenTiers(index, [...all])
  for (const id of trialRules.keys()) expect(all.has(id), id).toBe(true)
  expect(hiddenTiers(index, [...all].reverse())).toEqual(tiers)
  expect([...tiers.common, ...tiers.rare, ...tiers.trial].sort()).toEqual([...all].sort())
  expect(tiers.common).toEqual(expect.arrayContaining(['skill_yanmo', 'skill_shuihuajianshe']))
  expect(tiers.rare).toContain('skill_ruodianbiaoji')
  const { profile } = start()
  for (const f of content.families)
    for (const hidden of f.trial) {
      expect(content.trial(hidden)?.exclusive).toBe(true)
      for (const method of ['capture', 'hatch'] as const) {
        expect(() => collect(content, profile, { family: f.id, ivs, nature: 'Hardy', hidden }, method)).toThrow(
          /Invalid acquisition/,
        )
      }
    }
  expect(content.family('yite').trial).toHaveLength(8)
  expect(content.family('yite').common).toContain('skill_shuizhilingyu')
})

it.each([
  ['yitesanlianxing', ['feng', 'dian', 'bing']],
  ['guangyinghuanxiang', ['guang', 'an']],
  ['miewangsanjiaozhen', ['chong', 'fei', 'sha']],
  ['podibaolongzhan', ['di', 'long']],
  ['chaoshenjunengbo', ['chao', 'shen']],
  ['techaoshenzhanbo', ['te', 'chao', 'shen']],
  ['yuansusanmangzhen', ['cao', 'shui', 'huo']],
] as const)('credits only a complete %s formation with a confirmed finishing climax', (move, names) => {
  const c = start()
  expect(
    content
      .hiddenForms('yite', 'skill_' + move)
      ?.slice()
      .sort(),
  ).toEqual(names.map(n => 'pet_' + n + 'yite').sort())
  const team = names.map(name => {
    const id = 'pet_' + name + 'yite'
    const ultimate = index
      .getSpecies(id)
      .learnable_skills.find(s => !s.hidden && index.getSkill(s.skill_id).category === Category.Climax)
    return fighter(id, [ultimate?.skill_id ?? 'skill_zhuangji'])
  })
  const run = { ...c.run, wins: 20, team, lead: team[0].id }
  const finish = (rows: ReturnType<typeof evidence>[]) =>
    settleTrials(content, c.profile, run, run.lead, { ...trainer, enemies: [enemy] }, rows)
  const rows = team.map((m, i) => evidence(m.id, m.skills, i ? undefined : m.skills[0]))
  expect(finish(rows.slice(0, -1)).unlocked).toHaveLength(0)
  expect(finish(rows.map(row => ({ ...row, finisher: undefined }))).unlocked).toHaveLength(0)
  // The three-member lineup also satisfies the two-member trial.
  const expected =
    move === 'techaoshenzhanbo' ? ['skill_chaoshenjunengbo', 'skill_techaoshenzhanbo'] : ['skill_' + move]
  expect(finish(rows).profile.collection.yite.hidden).toEqual(expected)
})

it('shares domain progress but only teaches the current form its own domain', () => {
  const c = start()
  const cast = (species: string) => {
    const m = fighter(species, ['skill_yitelingyu'])
    return settleOriginalTrials(
      content,
      c.profile,
      { ...c.run, team: [m], lead: m.id },
      [{ ...evidence(m.id, m.skills), casts: { skill_yitelingyu: 30 } }],
      true,
    )
  }
  const starter = cast('pet_yite')
  expect(starter.unlocked).toHaveLength(13)
  expect(starter.learned).toEqual([])
  const wind = cast('pet_fengyite')
  expect(wind.profile.collection.yite.hidden).toEqual(starter.profile.collection.yite.hidden)
  expect(wind.learned.map(row => row.skill)).toEqual(['skill_fengzhilingyu'])
  expect(content.hiddenForms('yite', 'skill_yitedaluandou')).toEqual(['pet_zhanyite'])
})

it('requires the original knockout goal to unlock Yite Brawl through ordinary battles', () => {
  const c = start()
  const skill = 'skill_yitedaluandou'
  const move = 'skill_zhankuangshankongpo'
  const m = fighter('pet_zhanyite', [move])
  const run = { ...c.run, team: [m], lead: m.id }
  const champion = settleTrials(content, c.profile, run, m.id, { ...trainer, kind: 'champion', enemies: [enemy] })
  expect(champion.profile.collection.yite.hidden).not.toContain(skill)
  const prior = { ...c.profile, originalTrialProgress: { [m.species]: { [skill]: 49 } } }
  const short = settleOriginalTrials(content, prior, run, [evidence(m.id, [move])], true)
  expect(short.profile.collection.yite.hidden).not.toContain(skill)
  const original = settleOriginalTrials(content, short.profile, run, [evidence(m.id, [move], move)], true)
  expect(original.profile.collection.yite.hidden).toContain(skill)
  expect(original.profile.yiteBrawlWins).toBeUndefined()
  const saved = checkpointFor(content, scope, 1, { ...c, profile: original.profile })
  const restored = restore(content, scope, JSON.parse(JSON.stringify(saved)))
  expect(restored.campaign.profile.collection.yite.hidden).toContain(skill)
})

it('counts original victories from low levels, persists them, and unlocks without changing acquisition tiers', () => {
  const c = start()
  const m = { ...fighter('pet_dilante', ['skill_paida']), level: 8 }
  const other = { ...m, id: fighter('pet_dilante', ['skill_zhuangji'], 'alternate').id }
  const run = { ...c.run, team: [m, other], lead: m.id }
  const facts = [evidence(m.id, []), evidence(other.id, [])]
  const skill = 'skill_shuihuajianshe'
  expect(content.family('dilan').common).toContain(skill)
  expect(settleOriginalTrials(content, c.profile, run, facts, false).profile.originalTrialProgress).toBeUndefined()
  const first = settleOriginalTrials(content, c.profile, run, facts, true)
  expect(first.profile.originalTrialProgress?.[m.species]?.[skill]).toBe(1)
  const saved = checkpointFor(content, scope, 1, { ...c, profile: first.profile, run })
  let profile = restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign.profile
  expect(skillTrials(content, profile, m).find(t => t.skill === skill)?.hint).toBe('参战并获胜 · 1/50')
  const base = fighter('pet_dilan', ['skill_paida'])
  expect(skillTrials(content, profile, base).find(t => t.skill === skill)?.hint).toBe('参战并获胜 · 1/50')
  const early = { ...run, team: [base], lead: base.id }
  for (let win = 2; win <= 50; win++)
    profile = settleOriginalTrials(content, profile, early, [evidence(base.id, [])], true).profile
  expect(profile.collection.dilan.hidden).toContain(skill)
  expect(profile.originalTrialProgress?.[m.species]?.[skill]).toBeUndefined()
})

it('credits original direct defeats only for the named finishing skill', () => {
  const c = start()
  const m = { ...fighter('pet_akanasi', ['skill_xushuipao']), level: 8 }
  const run = { ...c.run, team: [m], lead: m.id }
  const row = evidence(m.id, m.skills)
  const skill = 'skill_jishuichuanliu'
  const count = (direct: string[]) =>
    settleOriginalTrials(content, c.profile, run, [{ ...row, direct }], false).profile.originalTrialProgress
  expect(count(['skill_paida'])).toBeUndefined()
  expect(count(['skill_xushuipao', 'skill_xushuipao'])?.[m.species]?.[skill]).toBe(2)
})

it.each([false, true])('uses the global rain mark at a real defeat (rain=%s)', async rain => {
  const c = start()
  const m = { ...fighter('pet_dilante', ['skill_paida']), hp: 0.1 }
  const rival = { ...enemy, level: 8, hp: 0.01 }
  const sent = enterBattle({ ...c, run: { ...c.run, team: [m], lead: m.id } }, { ...trainer, enemies: [rival] })
  const input = battleInput(sent.run, content)
  if (rain) input.options!.opening!.marks = [{ baseId: 'mark_global_yutian' }]
  const system = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const observation = observeBattle(content, sent.run, system)
  try {
    await system.ready()
    const decision = await system.waitForPendingDecision()
    const move = decision.selections[0].find(action => action.type === 'use-skill')
    if (!move) throw Error('No attack')
    await system.submitAction(move)
    const { campaign } = await observation.settle(sent)
    expect(observation.checkpoint()[0].defeats).toBe(1)
    expect(observation.checkpoint()[0].lowHpDefeats).toEqual({ 4: 1, 8: 1 })
    expect(observation.checkpoint()[0].weatherDefeats ?? []).toEqual(
      rain ? [{ mark: 'mark_global_yutian', skill: 'skill_paida' }] : [],
    )
    expect(campaign.profile.collection.dilan.hidden).toEqual(
      rain ? ['skill_yanmo', 'skill_ruodianbiaoji'] : ['skill_ruodianbiaoji'],
    )
  } finally {
    observation.dispose()
    await system.cleanup()
  }
})

async function yiludaDefeat(c: Journey, move: string, { field = false, roll = 0.5 } = {}) {
  // The climax needs all 100 rage, so start that battle with the field already active.
  const openingField = field && move === 'skill_liepozhanyuexi'
  const moves = field && !openingField ? ['skill_zhanyixilai', move] : [move]
  const actor = fighter('pet_yiluda', moves)
  const sent = enterBattle(
    { ...c, run: { ...c.run, team: [actor], lead: actor.id } },
    { ...trainer, enemies: [{ ...enemy, level: 8, hp: 0.01 }] },
  )
  const input = battleInput(sent.run, content)
  const opening = input.options!.opening!
  Object.values(opening.players!)[0].rage = 100
  if (openingField) opening.marks = [{ baseId: 'mark_global_guzhanchang' }]
  const battle = createHostBattle(catalog, input)
  const rng = vi.spyOn(battle, 'random').mockReturnValue(roll)
  const system = new LocalBattleSystem(battle, catalog)
  const watch = observeBattle(content, sent.run, system)
  try {
    await system.ready()
    for (const id of moves) {
      const decision = await system.waitForPendingDecision()
      const action = decision.selections[0].find(
        a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === id,
      )
      if (!action) throw Error('Unavailable skill: ' + id)
      await system.submitAction(action)
    }
    const { campaign } = await watch.settle(sent)
    expect(watch.checkpoint()[0].direct).toEqual([move])
    return restore(content, scope, checkpointFor(content, scope, 1, campaign)).campaign.profile
  } finally {
    rng.mockRestore()
    watch.dispose()
    await system.cleanup()
  }
}

it.each([
  ['skill_xinyuetouchui', '新月头槌', 'skill_yueyinbaoxi'],
  ['skill_yueyinbaoxi', '月银暴袭', 'skill_cangmangjiaoyue'],
  ['skill_liepozhanyuexi', '烈破斩月袭', 'skill_xinyuedaji'],
] as const)('伊鲁达只在古战场用%s击倒对手时推进对应隐技', async (move, name, hidden) => {
  const c = start()
  if (move === 'skill_yueyinbaoxi') c.profile.collection.yida.hidden.push(move)
  c.profile.originalTrialProgress = { pet_yiluda: { [hidden]: 29 } }
  const actor = fighter('pet_yiluda', [move])
  const trials = skillTrials(content, c.profile, actor, undefined, id => (id === move ? name : id))
  expect(trials.find(t => t.skill === hidden)?.hint).toBe('古战场时用' + name + '击倒对手 · 29/30')

  const before = await yiludaDefeat(c, move)
  expect(before.collection.yida.hidden).toEqual(c.profile.collection.yida.hidden)
  expect(before.originalTrialProgress?.pet_yiluda).toEqual({ [hidden]: 29 })
  const after = await yiludaDefeat(c, move, { field: true })
  expect(after.collection.yida.hidden).toEqual([...c.profile.collection.yida.hidden, hidden])
  expect(after.originalTrialProgress?.pet_yiluda).toBeUndefined()
})

it.each([0.34, 0.35])('伊鲁达用烈破斩击倒时仅实际降特防才解锁苍白之瀑 随机值=%s', async roll => {
  const profile = await yiludaDefeat(start(), 'skill_liepozhan', { roll })
  expect(profile.collection.yida.hidden).toEqual(roll < 0.35 ? ['skill_cangbaizhipu'] : [])
})

it('uses weather only from the defeat event, including the first event after restore', () => {
  const c = start()
  const m = fighter('pet_dilante', ['skill_paida'])
  const sent = enterBattle({ ...c, run: { ...c.run, team: [m], lead: m.id } }, { ...trainer, enemies: [enemy] })
  const rain = {
    marks: [{ baseId: 'mark_global_yutian', isActive: true, config: { mutexGroup: 'weather' } }],
  }
  const dry = { marks: [] }
  const event = { battleId: 'weather', turn: 1 }
  const defeat = {
    ...event,
    type: BattleMessageType.PetDefeated as const,
    data: { pet: enemy.id as petId, killer: m.id as petId },
  }
  const restored = observeEvidence(sent.run)
  restored.observe({ ...defeat, stateDelta: diff({}, rain) })
  expect(restored.snapshot()[0].weatherDefeats).toEqual([{ mark: 'mark_global_yutian' }])

  const expired = observeEvidence(sent.run)
  expired.observe({ ...event, type: BattleMessageType.TurnStart, data: { turn: 1 }, stateDelta: diff({}, rain) })
  expired.observe({ ...defeat, stateDelta: diff(rain, dry) })
  expired.observe({ ...event, type: BattleMessageType.TurnEnd, data: { turn: 1 }, stateDelta: diff(dry, rain) })
  expect(expired.snapshot()[0].defeats).toBe(1)
  expect(expired.snapshot()[0].weatherDefeats).toBeUndefined()
})

it('uses ordinary victories for former mode-specific original trials', () => {
  const c = start()
  const m = fighter('pet_kaluote', ['skill_paida'])
  const run = { ...c.run, team: [m], lead: m.id }
  const initial = {
    ...c.profile,
    originalTrialProgress: { [m.species]: { skill_shanxunya: 9, skill_shanguangya: 19 } },
  }
  const { profile } = settleOriginalTrials(content, initial, run, [evidence(m.id, [])], true)
  expect(profile.collection.kaluo.hidden).toEqual(expect.arrayContaining(['skill_shanxunya', 'skill_shanguangya']))
})

it('keeps the corrected climax moves as level 60 ordinary learnset entries', () => {
  for (const [form, move] of [
    ['pet_leikesi', 'skill_hongliannulongzhan'],
    ['pet_leikesasi', 'skill_hongliannulongzhan'],
    ['pet_akanasi', 'skill_chongnengjizhuangbo'],
    ['pet_zhanyite', 'skill_zhankuangshankongpo'],
  ]) {
    expect(index.getSkill(move).category).toBe(Category.Climax)
    expect(index.getSpecies(form).learnable_skills).toContainEqual({ skill_id: move, level: 60, hidden: false })
  }
  expect(content.family('aka').common).not.toContain('skill_chongnengjizhuangbo')
  expect(content.family('aka').rare).not.toContain('skill_chongnengjizhuangbo')
})

it('installs both source alternatives and resolves the two Pade move IDs separately', () => {
  const rules = installedTrials(index)
  const kinds = (move: string, form: string) =>
    rules
      .get(move)
      ?.original?.get(form)
      ?.map(trial => trial.kind)
  expect(kinds('skill_jiushuzhihuo', 'pet_palading')).toEqual(['battles', 'direct'])
  expect(kinds('skill_mingxiang', 'pet_heben')).toEqual(['direct', 'roundVictory'])
  expect(kinds('skill_qiankunzhiyan', 'pet_kaisa')).toEqual(['loweredDefeat', 'roundVictory'])
  expect(kinds('skill_kuanglongzhuilie', 'pet_leikesasi')).toEqual(['fullHpDefeat', 'maxAttackDefeat'])
  expect(kinds('skill_douzhanzhiyi', 'pet_leiaopade')).toEqual(['lowHpDefeat'])
  expect(kinds('skill_douzhanzhinu', 'pet_leiaopade')).toEqual(['battles'])
  expect(kinds('skill_yexingchongzhuang', 'pet_geerxike')).toEqual(['comboDefeat'])
})

it('requires both real climax casts for the twins and records both unlocks', () => {
  const c = start()
  const team = [fighter('pet_kateluo', ['skill_heiyalianbozhan']), fighter('pet_kaluote', ['skill_baiyalianbozhan'])]
  const run = { ...c.run, wins: 5, team, lead: team[1].id }
  const finish = (rows: ReturnType<typeof evidence>[]) =>
    settleTrials(content, c.profile, run, run.lead, { ...trainer, enemies: [enemy] }, rows)
  const rows = team.map(m => evidence(m.id, m.skills))
  expect(finish(rows.slice(1)).unlocked).toHaveLength(0)
  const { profile, unlocked } = finish(rows)
  expect(unlocked.map(u => u.family)).toEqual(['kate', 'kaluo'])
  expect(unlocked.map(u => u.skill)).toEqual(['skill_shengmoshizizhan', 'skill_shengmoshizizhan'])
  const saved = checkpointFor(content, scope, 1, {
    ...c,
    profile,
    run: { ...run, unlock: unlocked[0], otherUnlocks: unlocked.slice(1) },
  })
  expect(restore(content, scope, saved).campaign.run?.otherUnlocks).toEqual(unlocked.slice(1))
})

it('records first-turn defeats only when the partner is available', () => {
  const c = start()
  const actor = fighter('pet_maoguai', ['skill_chongzhuang'])
  const partner = fighter('pet_dayanzai', ['skill_chongzhuang'])
  const finish = (hp: number, openingDefeat?: true) =>
    settleTrials(
      content,
      c.profile,
      { ...c.run, wins: 10, lead: actor.id, team: [actor, { ...partner, hp }] },
      actor.id,
      { ...trainer, enemies: [enemy] },
      [{ ...evidence(actor.id, actor.skills, actor.skills[0]), openingDefeat }],
    )
  expect(finish(1).unlocked).toHaveLength(0)
  expect(finish(0, true).unlocked).toHaveLength(0)
  expect(finish(1, true).profile.collection.maoguai.hidden).toEqual(['skill_xuanfengduyandan'])
})

it('checks the opening order and attributes a paired defeat to the correct partner', () => {
  const c = start()
  const first = fighter('pet_duopuli', ['skill_chongzhuang'])
  const second = fighter('pet_duomosang', ['skill_chongfeng'])
  const team = [first, second]
  const finish = (previousLead: string, lead: string) =>
    settleTrials(
      content,
      c.profile,
      { ...c.run, previousLead, wins: 10, lead, team },
      lead,
      { ...trainer, enemies: [enemy] },
      team.map(m => evidence(m.id, m.skills, m.id === lead ? m.skills[0] : undefined)),
    )
  expect(finish(first.id, first.id).unlocked).toHaveLength(0)
  expect(finish(first.id, second.id).profile.collection.duoli.hidden).toEqual(['skill_tongganyindiao'])
  expect(finish(second.id, first.id).profile.collection.duoli.hidden).toEqual(['skill_binghuzhiwu'])
})

it('tracks real participation and distinguishes single-battle switch totals from journey victories', () => {
  const c = start()
  const relay = fighter('pet_ailudake', ['skill_zhuangji'])
  const lord = fighter('pet_sadan', ['skill_shenpan_jiangtefang'])
  const run = {
    ...c.run,
    wins: 30,
    team: [relay, lord],
    lead: relay.id,
    trialProgress: { [lord.id]: { skill_mingwangmieshi: 29 } },
  }
  const finish = (switchedIn: number, joined: boolean) =>
    settleTrials(content, c.profile, run, relay.id, { ...trainer, enemies: [enemy] }, [
      { ...evidence(relay.id, relay.skills), switchedIn },
      ...(joined ? [evidence(lord.id, lord.skills)] : []),
    ])
  expect(finish(2, false).unlocked).toHaveLength(0)
  expect(finish(2, false).progress).toEqual(run.trialProgress)
  expect(finish(3, true).unlocked.map(u => u.skill)).toEqual(['skill_xiezuojieli', 'skill_mingwangmieshi'])
})

it('keeps repeated casts separate by member and rejects orphan or over-complete saved counters', () => {
  const c = start()
  const skill = 'skill_changmingbuzhi'
  const first = fighter('pet_acai', [skill], 'alpha')
  const second = fighter('pet_acai', [skill], 'beta')
  const team = [first, second],
    lead = first.id
  const run = { ...c.run, team, lead, wins: 15 }
  const finish = (times: number) =>
    settleTrials(
      content,
      c.profile,
      run,
      lead,
      { ...trainer, enemies: [enemy] },
      team.map(m => ({ ...evidence(m.id, m.skills), casts: { [skill]: m === first ? times : 1 } })),
    )
  const counters = (id: string, value: number) => ({ [id]: { skill_lingdangshouhu: value } })
  expect(finish(9).progress).toEqual({ ...counters(first.id, 9), ...counters(second.id, 1) })
  expect(finish(9).unlocked).toHaveLength(0)
  expect(finish(10).profile.collection.abao.hidden).toEqual(['skill_lingdangshouhu'])
  expect(finish(10).progress).toBeUndefined()
  const save = (id: string, value: number) =>
    checkpointFor(content, scope, 1, { ...c, run: { ...run, trialProgress: counters(id, value) } })
  expect(() => save(enemy.id, 1)).toThrow('Missing trial member')
  expect(() => save(first.id, 10)).toThrow('Invalid trial progress')
})

async function waterRound(c: Journey, restoreAtDebit: boolean, spend: boolean) {
  let sent = enterBattle(c, { ...trainer, enemies: [enemy] })
  const input = battleInput(sent.run, content)
  const make = () => new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  let system = make(),
    watch = observeBattle(content, sent.run, system)
  try {
    await system.ready()
    for (let i = 0; i < 50; i++) {
      const decision = await system.waitForPendingDecision()
      const state = await system.getState(undefined, true)
      if (state.status === BattleStatus.Ended) break
      if (i === 2 && restoreAtDebit) {
        const snapshot = await system.createRuntimeSnapshot()
        if (sent.run.phase.kind !== 'battle') throw Error('Missing encounter')
        const cp = checkpointFor(
          content,
          scope,
          1,
          { ...sent, run: { ...sent.run, phase: { ...sent.run.phase, evidence: watch.checkpoint() } } },
          snapshot,
        )
        const saved = restore(content, scope, JSON.parse(JSON.stringify(cp)))
        watch.dispose()
        await system.cleanup()
        sent = journey(saved.campaign)
        system = make()
        watch = observeBattle(content, sent.run, system)
        await system.restoreRuntimeSnapshot(saved.battle!)
        await system.ready()
        await system.waitForPendingDecision()
      }
      const key = i === 0 ? 'skill_shuiwenzhenji' : i === 1 && spend ? 'skill_hailangzhenji' : 'skill_paida'
      const skill = state.players[0].team![0].skills!.find(s => s.baseId === key)!
      const action = decision.selections[0].find(a => a.type === 'use-skill' && a.skill === skill.id)
      if (!action) throw Error('Unavailable skill: ' + key)
      await system.submitAction(action)
    }
    const { campaign } = await watch.settle(sent)
    const market = marketWindow(content, campaign)
    market.actions.execute(market.pass())
    return market.actions.checkpoint.state
  } finally {
    watch.dispose()
    await system.cleanup()
  }
}

it('counts actual resource debits once across battle and journey restore and ignores unused stacks', async () => {
  const c = start()
  const m = fighter('pet_akanasi', ['skill_shuiwenzhenji', 'skill_hailangzhenji', 'skill_paida'])
  c.run.team = [m]
  c.run.lead = m.id
  expect((await waterRound(c, false, false)).run.trialProgress).toBeUndefined()
  let next = await waterRound(c, true, true)
  expect(next).toEqual(await waterRound(c, false, true))
  for (let n = 1; n < 4; n++) {
    expect(next.run.trialProgress?.[m.id]?.skill_jishuichuanliu).toBe(n)
    expect(skillTrials(content, next.profile, m, next.run).find(t => t.skill === 'skill_jishuichuanliu')?.hint).toBe(
      '一战消耗 2 层水纹震击，或累计消耗 4 层 · ' + n + '/4；或用skill_xushuipao击败对手 · 0/30',
    )
    const cp = checkpointFor(content, scope, n, next)
    next = await waterRound(journey(restore(content, scope, JSON.parse(JSON.stringify(cp))).campaign), false, true)
  }
  expect(next.run.trialProgress).toBeUndefined()
  expect(next.profile.collection.aka.hidden).toEqual(['skill_jishuichuanliu'])
  expect(c.profile.collection.aka.hidden).toHaveLength(0)
})

it('restores a captured resource spend and credits its victory once without unlocking a knockout trial', async () => {
  const c = start()
  const charge = fighter('pet_akanasi', ['skill_shuiwenzhenji', 'skill_hailangzhenji', 'skill_paida'], 'charge')
  const king = fighter('pet_sadan', ['skill_shenpan_jiangtefang'], 'king')
  const lead = fighter('pet_duopuli', ['skill_chongzhuang'], 'lead')
  const finisher = fighter('pet_duomosang', ['skill_chongfeng'], 'finisher')
  const run = {
    ...c.run,
    team: [lead, charge, king, finisher],
    lead: lead.id,
    trialProgress: { [king.id]: { skill_mingwangmieshi: 28 } },
  }
  const initial = addCapsules({ ...c, run }, 'master')
  const sent = enterBattle(initial, {
    kind: 'wild',
    id: 'capture trial',
    enemies: [enemy],
    capture: { baseChance: 1 },
  })
  const make = (state: Journey) =>
    new LocalBattleSystem(createHostBattle(catalog, journeyBattleInput(content, state)), catalog)
  let host = make(sent)
  let watch = observeBattle(content, sent.run, host)
  try {
    await host.ready()
    const act = async (matches: (selection: PlayerSelection) => boolean) => {
      const action = (await host.waitForPendingDecision()).selections[0].find(matches)
      if (!action) throw Error('Expected native battle action')
      await host.submitAction(action)
    }
    const switchTo = (id: string) => act(s => s.type === 'switch-pet' && s.pet === id)
    const cast = async (id: string) => {
      await host.waitForPendingDecision()
      const state = await host.getState(undefined, true)
      const skill = state.players[0].team?.find(m => m.id === charge.id)?.skills?.find(s => s.baseId === id)
      if (!skill) throw Error('Missing skill ' + id)
      await act(s => s.type === 'use-skill' && s.skill === skill.id)
    }

    await switchTo(charge.id)
    await cast('skill_shuiwenzhenji')
    await cast('skill_hailangzhenji')
    await switchTo(king.id)
    await switchTo(finisher.id)

    await host.waitForPendingDecision()
    const beforeCapture = await host.getState(undefined, true)
    expect(beforeCapture.players[1].team?.[0].currentHp).toBeGreaterThan(0)
    expect(
      beforeCapture.players[0].team
        ?.find(m => m.id === charge.id)
        ?.marks.find(m => m.baseId === 'expedition/trial/mark_shuiwenzhenji')?.stack,
    ).toBe(2)
    const battleSnapshot = await host.createRuntimeSnapshot()
    if (sent.run.phase.kind !== 'battle') throw Error('Missing encounter')
    const savedRun = {
      ...sent,
      run: {
        ...sent.run,
        phase: { ...sent.run.phase, evidence: watch.checkpoint() },
      },
    }
    const checkpoint = checkpointFor(content, scope, 1, savedRun, battleSnapshot)
    const restored = restore(content, scope, JSON.parse(JSON.stringify(checkpoint)))
    watch.dispose()
    await host.cleanup()

    const resumed = journey(restored.campaign)
    expect(resumed.run.trialProgress).toEqual(run.trialProgress)
    host = make(resumed)
    watch = observeBattle(content, resumed.run, host)
    await host.restoreRuntimeSnapshot(restored.battle!)
    await host.ready()
    await act(s => s.type === 'action' && s.action === captureActionId && s.option === 'master')

    const { campaign } = await watch.settle(resumed)
    expect(campaign.run).toMatchObject({ wins: 1, phase: { kind: 'recruit' } })
    expect(campaign.profile.wins).toBe(1)
    expect(campaign.run.trialProgress?.[charge.id]?.skill_jishuichuanliu).toBe(1)
    expect(campaign.run.trialProgress?.[king.id]?.skill_mingwangmieshi).toBe(29)
    expect(campaign.run.unlock).toBeUndefined()
    expect(campaign.profile.collection.aka.hidden).not.toContain('skill_jishuichuanliu')
    expect(campaign.profile.collection.sadan.hidden).not.toContain('skill_mingwangmieshi')
    expect(campaign.profile.collection.duoli.hidden).not.toContain('skill_tongganyindiao')
    expect(watch.checkpoint().find(row => row.member === finisher.id)).toMatchObject({ defeats: 0 })
    expect(watch.checkpoint().find(row => row.member === finisher.id)?.finisher).toBeUndefined()
    const savedCatch = checkpointFor(content, scope, 2, campaign)
    const caught = journey(restore(content, scope, JSON.parse(JSON.stringify(savedCatch))).campaign)
    const recruit = captureWindow(content, caught)
    recruit.actions.execute(recruit.recruit('keep'))
    const rewarded = recruit.actions.checkpoint.state
    expect(rewarded.run.trialProgress).toEqual(campaign.run.trialProgress)
    expect(rewarded.run.wins).toBe(1)
    expect(rewarded.profile.collection.yite.captured).toBe(c.profile.collection.yite.captured + 1)
  } finally {
    watch.dispose()
    await host.cleanup()
  }
}, 15000)

it('requires both domains from this branch, in order and before the knockout, across a restored decision', () => {
  const c = start()
  const first = 'skill_yitelingyu',
    second = 'skill_fengzhilingyu'
  const m = fighter('pet_fengyite', [first, second, 'skill_zhuangji'])
  const profile = collect(content, c.profile, { family: 'yite', nature: 'Hardy', ivs, hidden: second }, 'capture')
  const sent = enterBattle(
    { ...c, profile, run: { ...c.run, team: [m], lead: m.id } },
    { ...trainer, enemies: [enemy] },
  )
  if (sent.run.phase.kind !== 'battle') throw Error()
  const run = sent.run
  const phase = sent.run.phase
  const cast = (baseSkill: string) => ({
    battleId: 'order',
    turn: 1,
    stateDelta: undefined,
    type: BattleMessageType.SkillUse as const,
    data: {
      user: m.id as petId,
      target: AttackTargetOpinion.opponent,
      skill: m.id as skillId,
      baseSkill: baseSkill as baseSkillId,
      rage: 0,
    },
  })
  const check = (moves: string[], before: number) => {
    const initial = observeEvidence(run)
    initial.observe(cast(moves[0]))
    const restored = observeEvidence({
      ...run,
      phase: { ...phase, evidence: JSON.parse(JSON.stringify(initial.snapshot())) },
    })
    for (const id of moves.slice(1, before)) restored.observe(cast(id))
    restored.observe({
      battleId: 'order',
      turn: 3,
      stateDelta: undefined,
      type: BattleMessageType.PetDefeated,
      data: { pet: enemy.id as petId, killer: m.id as petId },
    })
    for (const id of moves.slice(before)) restored.observe(cast(id))
    return settleOriginalTrials(content, profile, run, restored.snapshot(), true).profile.collection.yite.hidden
  }
  expect(check([second, first], 2)).not.toContain('skill_longjuankuangfeng')
  expect(check([first, second], 1)).not.toContain('skill_longjuankuangfeng')
  expect(check([first, second], 2)).toContain('skill_longjuankuangfeng')
})

it('persists independent cast totals across journeys, including a completed component', () => {
  const c = start()
  const m = fighter('pet_duomosang', ['skill_jinyin', 'skill_zaoyin'])
  const run = { ...c.run, team: [m], lead: m.id }
  const skill = 'skill_yinzhiwang'
  const play = (casts: Record<string, number>, profile = c.profile, serial = run.serial) =>
    settleOriginalTrials(
      content,
      profile,
      { ...run, serial },
      [{ ...evidence(m.id, Object.keys(casts)), casts }],
      false,
    ).profile
  const partial = play({ skill_jinyin: 60, skill_zaoyin: 29 })
  expect(partial.collection.duomo.hidden).not.toContain(skill)
  const saved = checkpointFor(content, scope, 1, { ...c, profile: partial, run })
  const profile = restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign.profile
  expect(skillTrials(content, profile, m).find(t => t.skill === skill)?.hint).toContain('29/30')
  const learned = play({ skill_zaoyin: 1 }, profile, run.serial + 1)
  expect(learned.collection.duomo.hidden).toContain(skill)
  expect(learned.originalTrialProgress?.[m.species]?.[skill + '|m0']).toBeUndefined()
})

it('credits a marked knockout only to the original learner, with the mark active at confirmation', () => {
  const c = start()
  const satan = fighter('pet_sadan', ['skill_yuwangzhiyi'])
  const ally = c.run.team[0]
  const sent = enterBattle(
    { ...c, run: { ...c.run, team: [satan, ally], lead: satan.id } },
    { ...trainer, enemies: [enemy] },
  )
  function progress(killer: string, active: boolean) {
    const watcher = observeEvidence(sent.run)
    const state = {
      players: [
        {
          activePet: killer,
          team: [{ id: killer, speciesID: killer === satan.id ? ally.species : satan.species, marks: [] }],
        },
        {
          activePet: enemy.id,
          team: [{ id: enemy.id, marks: [{ baseId: 'mark_meihuo', stack: 1, isActive: active }] }],
        },
      ],
    }
    watcher.observe({
      type: BattleMessageType.PetDefeated,
      battleId: 'marked',
      turn: 2,
      stateDelta: diff({}, state),
      data: { pet: enemy.id as petId, killer: killer as petId },
    })
    const result = settleOriginalTrials(content, c.profile, sent.run, watcher.snapshot(), true)
    return result.profile.originalTrialProgress?.pet_sadan?.skill_lianyuhaojie
  }
  expect(progress(ally.id, true)).toBeUndefined()
  expect(progress(satan.id, false)).toBeUndefined()
  expect(progress(satan.id, true)).toBe(1)
})

it('does not count a failed cast when resuming a legacy evidence row', () => {
  const c = start()
  const m = fighter('pet_fengyite', ['skill_yitelingyu'])
  const sent = enterBattle({ ...c, run: { ...c.run, team: [m], lead: m.id } }, { ...trainer, enemies: [enemy] })
  if (sent.run.phase.kind !== 'battle') throw Error()
  const watch = observeEvidence({ ...sent.run, phase: { ...sent.run.phase, evidence: [evidence(m.id, [])] } })
  watch.observe({
    battleId: 'fail',
    turn: 1,
    type: BattleMessageType.SkillUseFail,
    stateDelta: undefined,
    data: { user: m.id as petId, skill: m.skills[0] as skillId, reason: 'no_rage' },
  })
  expect(watch.snapshot()[0].casts).toBeUndefined()
  expect(
    settleOriginalTrials(content, c.profile, sent.run, watch.snapshot(), false).profile.originalTrialProgress
      ?.pet_fengyite,
  ).toBeUndefined()
})

it('月翼袭只累计自身属性微弱的击倒 第30次解锁', () => {
  const c = start()
  const m = fighter('pet_temiti', ['skill_wuyixuan'])
  const sent = enterBattle({ ...c, run: { ...c.run, team: [m], lead: m.id } }, { ...trainer, enemies: [enemy] })
  const initial = { ...c.profile, originalTrialProgress: { pet_temiti: { skill_yueyixi: 29 } } }
  for (const element of ['Grass', 'Water', 'Fire']) {
    const observer = observeEvidence(sent.run)
    const players = [
      [m.id, 'Bug'],
      [enemy.id, element],
    ].map(([id, element]) => ({
      activePet: id,
      team: [{ id, element, marks: [], currentHp: 1, maxHp: 1 }],
    }))
    observer.observe({
      battleId: 'affinity',
      turn: 1,
      type: BattleMessageType.PetDefeated,
      data: { pet: enemy.id as petId, killer: m.id as petId },
      stateDelta: diff({}, { players }),
    })
    const result = settleOriginalTrials(content, initial, sent.run, observer.snapshot(), true)
    expect(result.profile.collection.tete.hidden.includes('skill_yueyixi')).toBe(element === 'Fire')
  }
})

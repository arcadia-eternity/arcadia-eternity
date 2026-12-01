import assert from 'node:assert/strict'

export async function verifySharedSourceWindow(catalog) {
  const stats = { hp: 0, atk: 0, spa: 0, def: 0, spd: 0, spe: 0 }
  const pet = { name: 'Audit', species: 'pet_dilan', level: 100, nature: 'Hardy', ivs: stats, evs: stats, maxHp: 10000 }
  const withPofang = { ...pet, skills: ['skill_pofangyiji'] }
  const [source, target] = catalog.parsePlayers([
    { name: 'A', team: [withPofang, withPofang] },
    { name: 'B', team: [{ ...pet, skills: ['skill_qili'] }] },
  ])
  const battle = catalog.createBattle(source, target, {
    rngSeed: 'shared-source-audit',
    timerConfig: { enabled: false },
  })
  const pofang = () => target.activePet.marks.filter(mark => mark.baseId === 'mark_pofang')
  const cast = () => {
    const skill = source.activePet.skills[0]
    return { type: 'use-skill', player: source.id, skill: skill.id, target: skill.target }
  }
  async function round(selection) {
    await battle.waitForInputReady()
    source.currentRage = selection.type === 'do-nothing' ? 0 : source.maxRage
    target.currentRage = 0
    const end = Promise.withResolvers()
    const listener = message => {
      if (message.type === 'TURN_END') end.resolve()
    }
    battle.registerListener(listener)
    try {
      assert(battle.setSelection(selection), `Rejected ${selection.type}`)
      assert(battle.setSelection({ type: 'do-nothing', player: target.id }), 'Rejected target wait')
      await end.promise
    } finally {
      battle.unregisterListener(listener)
    }
  }
  battle.random = () => 0.5
  const running = battle.startBattle().catch(error => error)
  let stopped
  try {
    const hpBeforeFirst = target.activePet.currentHp
    await round(cast())
    const unmarkedDamage = hpBeforeFirst - target.activePet.currentHp
    assert(unmarkedDamage > 0)
    const [mark] = pofang()
    assert.equal(mark?.actionClock?.actorId, source.id)
    assert.equal(mark.duration, 5)
    await round({ type: 'switch-pet', player: source.id, pet: source.team[1].id })
    assert.equal(mark.duration, 4)
    await round({ type: 'do-nothing', player: source.id })
    assert.equal(mark.duration, 3)
    await round(cast())
    assert.deepEqual(
      pofang().map(mark => [mark.id, mark.stack, mark.duration]),
      [[mark.id, 50, 5]],
    )
    const hpBeforeSharedHit = target.activePet.currentHp
    await round(cast())
    const sharedDamage = hpBeforeSharedHit - target.activePet.currentHp
    assert(
      Math.abs(sharedDamage - unmarkedDamage * 1.5) <= 1,
      `Expected +50%, damage ${unmarkedDamage} → ${sharedDamage}`,
    )
    assert.deepEqual(
      pofang().map(mark => [mark.id, mark.stack, mark.duration]),
      [[mark.id, 50, 5]],
    )
    console.log(
      `破防：换场和等待扣期，同侧重施刷新单实例至 5，伤害 ${unmarkedDamage} → ${sharedDamage}（+50%，含取整）。`,
    )
  } finally {
    await battle.cleanup()
    stopped = await running
  }
  if (stopped && stopped.message !== 'Battle cancelled') throw stopped
}

export async function verifyNextRoundMigration(catalog) {
  const { TurnPhase } = await import('@arcadia-eternity/battle/engine')
  const markId = 'mark_guanghuizhiying'
  const stats = { hp: 0, atk: 0, spa: 0, def: 0, spd: 0, spe: 0 }
  const pet = { name: 'Audit', species: 'pet_dilan', level: 100, nature: 'Hardy', ivs: stats, evs: stats, maxHp: 10000 }
  for (const followUp of ['use-skill', 'do-nothing']) {
    const [caster, holder] = catalog.parsePlayers([
      { name: 'A', team: [{ ...pet, skills: ['skill_guanghuizhiying'] }] },
      { name: 'B', team: [{ ...pet, skills: ['skill_paida'] }] },
    ])
    const battle = catalog.createBattle(caster, holder, {
      rngSeed: 'next-round-audit',
      timerConfig: { enabled: false },
    })
    try {
      caster.currentRage = caster.maxRage
      holder.currentRage = holder.maxRage
      battle.random = () => 0.5
      const castSkill = caster.activePet.skills[0]
      const holderSkill = holder.activePet.skills[0]
      const priority = holderSkill.priority
      const castRound = new TurnPhase(battle)
      caster.selection = { type: 'use-skill', player: caster.id, skill: castSkill.id }
      holder.selection = { type: 'use-skill', player: holder.id, skill: holderSkill.id }
      const castResult = await battle.phaseManager.runAsync(castRound)
      assert.equal(castResult.success, true, String(castResult.error))
      const mark = holder.activePet.marks.find(mark => mark.baseId === markId)
      assert.equal(mark?.duration, 1, '施加回合应跳过扣减')
      assert.equal(
        castRound.context.appledContexts.find(use => use.origin === holder).priority,
        priority,
        '施加回合的排序已完成',
      )
      assert.equal(holderSkill.priority, priority - 1)

      const nextRound = new TurnPhase(battle)
      caster.selection = { type: 'do-nothing', player: caster.id }
      holder.selection = {
        type: followUp,
        player: holder.id,
        ...(followUp === 'use-skill' && { skill: holderSkill.id }),
      }
      const nextResult = await battle.phaseManager.runAsync(nextRound)
      assert.equal(nextResult.success, true, String(nextResult.error))
      assert.equal(
        nextRound.context.appledContexts.find(use => use.origin === holder)?.priority,
        followUp === 'use-skill' ? priority - 1 : undefined,
      )
      assert.equal(mark.isActive, false, `${followUp} 后首个合资格回合末应到期`)
      assert.equal(holderSkill.priority, priority)
    } finally {
      await battle.cleanup()
    }
  }
  console.log('光辉之影：施加回合跳过扣减，下个在场回合出招或等待均到期')
}

export async function verifyRuntimeEdges(catalog, sourceId, chooserId, temporaryEdges, nativeUses) {
  const { SkillPhase, TurnContext, TurnPhase, UseSkillContext, setGlobalLogger } =
    await import('@arcadia-eternity/battle/engine')
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })

  function createBattle(skillId, maxHp, opponentSkill = 'skill_paida') {
    const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
    const pet = { name: 'Audit', species: 'pet_dilan', level: 100, nature: 'Hardy', ivs: stats, evs: stats }
    const [owner, opponent] = catalog.parsePlayers([
      { name: 'A', team: [{ ...pet, skills: [skillId], maxHp }] },
      { name: 'B', team: [{ ...pet, skills: [opponentSkill], maxHp: 10000 }] },
    ])
    const battle = catalog.createBattle(owner, opponent, {
      rngSeed: 'mark-clock-audit',
      timerConfig: { enabled: false },
    })
    owner.currentRage = owner.maxRage
    return { battle, owner, opponent, skill: owner.activePet.skills[0] }
  }

  assert.strictEqual(catalog.getSkill(sourceId).effects[0], catalog.getEffect(chooserId))
  assert.deepEqual(catalog.getEffect(chooserId).triggers, ['BeforeSort'])
  const candidateEffects = temporaryEdges.map(edge => catalog.getEffect(edge.id))
  async function verifyTemporary(edge, shouldApply, { hp = 50, random = 0, opponentFirst = false } = {}) {
    const { battle, owner, opponent, skill } = createBattle(sourceId, 600, 'skill_qili')
    try {
      owner.activePet.currentHp = hp
      battle.random = () => random
      const shuffle = battle.shuffle.bind(battle)
      let admissions = 0
      battle.shuffle = values => {
        if (!values.some(value => candidateEffects.includes(value))) return shuffle(values)
        assert.equal(values.length, candidateEffects.length)
        for (const [index, candidate] of values.entries()) assert.strictEqual(candidate, candidateEffects[index])
        admissions++
        return [catalog.getEffect(edge.id), ...values.filter(value => value.id !== edge.id)]
      }
      owner.selection = { player: owner.id, type: 'use-skill', skill: skill.id }
      if (opponentFirst) {
        const opponentSkill = opponent.activePet.skills[0]
        opponentSkill.attributeSystem.updateBaseValue('priority', skill.priority + 1)
        opponent.selection = { player: opponent.id, type: 'use-skill', skill: opponentSkill.id }
      } else {
        opponent.selection = { player: opponent.id, type: 'do-nothing' }
      }
      const turn = new TurnPhase(battle)
      const result = await battle.phaseManager.runAsync(turn)
      assert.equal(result.success, true, String(result.error))
      assert.equal(admissions, 1, edge.id)
      assert.equal(turn.context.appledContexts[0].origin, opponentFirst ? opponent : owner)
      const use = turn.context.appledContexts.find(context => context.origin === owner)
      assert.equal(use.priority, skill.priority, '当前 BeforeSort 队列不能重播先制候选')
      const targets = { ownerPet: owner.activePet, opponentActive: opponent.activePet }
      for (const candidate of temporaryEdges.filter(value => value.mark)) {
        for (const [target, pet] of Object.entries(targets)) {
          const applied = pet.marks.find(mark => mark.baseId === candidate.mark)
          const applies = candidate === edge && shouldApply && edge.targets.includes(target)
          assert.equal(applied?.stack, applies ? edge.stack : undefined, `${edge.id} → ${candidate.mark} (${target})`)
        }
      }
      assert.equal(skill.temporaryEffects.length, 0, '临时挂载需在回合清理')
    } finally {
      await battle.cleanup()
    }
  }
  for (const edge of temporaryEdges) {
    assert.deepEqual(catalog.getEffect(edge.id).triggers, [edge.phase], edge.id)
    await verifyTemporary(edge, edge.phase === 'OnHit')
  }
  const [conditional, , accuracy] = temporaryEdges
  await verifyTemporary(conditional, false, { hp: 75 })
  await verifyTemporary(conditional, false, { opponentFirst: true })
  await verifyTemporary(accuracy, false, { random: 0.9999 })

  for (const row of nativeUses) {
    const effect = catalog.getEffect(row.id)
    assert(catalog.getSkill(row.source.id).effects.includes(effect), row.id)
    assert.deepEqual(effect.triggers, [row.phase], row.id)
    const samples = []
    for (const hp of [row.params.baseline, row.params.baseline + 77]) {
      const { battle, owner, opponent, skill } = createBattle(row.source.id, hp)
      try {
        assert.equal(owner.activePet.stat.maxHp, hp)
        owner.activePet.currentHp = row.params.baseline - 10
        const config = catalog.parametersFor(row.id)
        for (const [name, value] of Object.entries(row.params)) {
          const address = `ae:param:${JSON.stringify([row.id, 'parameters', name])}`
          assert.equal(config.read(battle.configSystem, address), value, `${row.id}:${name}`)
        }
        battle.random = () => 0.5
        const use = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, skill.target, skill)
        use.hitOverrides.push({ willHit: true, priority: 1000 })
        const hpBefore = opponent.activePet.currentHp
        const result = battle.phaseManager.run(new SkillPhase(use))
        assert.equal(result.success, true, String(result.error))
        assert.equal(use.hitResult, true, row.id)
        const excess = hp - row.params.baseline
        for (const id of row.affectedMarks) {
          const mark = owner.activePet.marks.find(mark => mark.baseId === id)
          assert.equal(mark?.stack, excess ? Math.floor(excess * row.params.scale) : undefined, `${row.id} → ${id}`)
          if (mark)
            assert.equal(
              mark.duration,
              mark.base.config.persistent ? -1 : mark.base.config.duration,
              `${row.id}: 默认期限`,
            )
          assert(!opponent.activePet.marks.some(mark => mark.baseId === id), `${row.id} 使用了错误的印记目标`)
        }
        samples.push({ power: use.power, damage: hpBefore - opponent.activePet.currentHp })
      } finally {
        await battle.cleanup()
      }
    }
    const [baseline, excess] = samples
    if (row.definition.id === 'power-from-max-hp-excess') assert.equal(excess.power - baseline.power, 77, row.id)
    if (row.definition.id === 'damage-from-max-hp-excess') assert.equal(excess.damage - baseline.damage, 77, row.id)
  }
  console.log('战斗边验证通过：4 个临时候选、后手／生命阈值／落空反例、4 个原生行为实例在阈值处及阈值以上的参数和效果')
}

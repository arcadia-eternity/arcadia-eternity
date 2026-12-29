// Produce read-only effect metadata at the same trusted build step as the mark relations.
export function collectBaseEffectSemantics(
  catalog,
  { operationsOf, markRelationsOf, skillParameters, skillMarkRelations, EffectTrigger },
) {
  const passiveSources = {}
  const costs = {}
  for (const mark of catalog.marks) {
    if (!mark.tags.includes('ability')) continue
    const sources = markRelationsOf(mark)
      .filter(row => row.operation === 'add' && row.target === 'self')
      .map(row => row.markId)
    if (sources.length) passiveSources[mark.id] = [...new Set(sources)]
  }
  const effects = new Map()
  const gates = {}
  const conditions = {}
  const enemy = t => ['opponent', 'skillTarget', 'hitTarget'].includes(t)
  const benign = markId =>
    catalog.getMark(markId).tags.some(tag => tag === 'duration:damage-over-time' || tag === 'accuracy-loss')
  const traits = {}
  for (const effect of catalog.effects) {
    const tags = effect.tags ?? []
    const blocksAction =
      effect.triggers.some(
        trigger => trigger === EffectTrigger.BeforeUseSkillCheck || trigger === EffectTrigger.OnDetermineSelections,
      ) && operationsOf(effect).some(op => ['disableContext', 'disableSelections', 'setSkill'].includes(op.operation))
    const selected = [
      ...tags.filter(tag => tag === 'fixed-damage' || tag === 'hp-cost'),
      ...(blocksAction ? ['action-restriction'] : []),
    ]
    if (selected.length) traits[effect.id] = selected
  }
  const status = id => catalog.getMark(id).tags.some(t => ['status', 'exceptional'].includes(t))
  for (const skill of catalog.skills) {
    const chances = skillParameters(skill, { role: 'triggerChance' })
    for (const effect of skill.effects) {
      if (effects.has(effect.id)) continue
      const ops = operationsOf(effect).map(({ operation, target, stat, direction }) =>
        direction ? [operation, target, stat, direction] : target ? [operation, target] : [operation],
      )
      const params = chances.filter(p => p.effectId === effect.id)
      const relations = skillMarkRelations(skill).filter(r => r.effectId === effect.id)
      for (const row of relations) {
        const cost = row.parameters.cost?.[0]?.defaultValue
        if (typeof cost === 'number') (costs[effect.id] ??= {})[row.markId] = cost
      }
      // Only simple, uniform gates. Neither alternate branches nor arbitrary
      // random expressions are eligible, even when they expose a numeric tag.
      if (ops.length === 1 && effect.condition) {
        const [[operation, target, stat, direction]] = ops
        const [rel] = relations
        if (params.length === 1 && params[0].defaultValue > 0 && params[0].defaultValue < 100) {
          const [p] = params
          const stage =
            operation === 'changeStatStage' &&
            ((target === 'self' && direction === 'up') || (enemy(target) && direction === 'down'))
          const statusChance =
            operation === 'addMark' &&
            enemy(target) &&
            rel?.operation === 'add' &&
            relations.length === 1 &&
            benign(rel.markId)
          if ((stage || statusChance) && !effect.tags?.includes('chances-alter-outcome'))
            gates[effect.id] = [p.address, p.defaultValue, stage ? stat : rel.markId]
        }
        if (
          ['amplifyPower', 'addPower'].includes(operation) &&
          !params.length &&
          relations.length === 1 &&
          rel.operation === 'check' &&
          rel.markId &&
          status(rel.markId) &&
          !effect.tags?.includes('power-depends-on-mark-stacks') &&
          enemy(rel.target)
        )
          conditions[effect.id] = rel.markId
      }
      if (ops.length) effects.set(effect.id, ops)
    }
  }
  return { passiveSources, costs, operations: Object.fromEntries(effects), gates, conditions, traits }
}

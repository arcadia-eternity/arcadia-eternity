import { hasElement, type EnvironmentRules } from '@arcadia-eternity/const'
import { isRecord, type UnknownRecord } from './types.ts'

type Team = NonNullable<EnvironmentRules['team']>
type Draft = NonNullable<Team['randomDraft']>
type Selector = Draft['conditions'][number]['benefitsFrom'][number]

function invalid(detail: string): never {
  throw Object.assign(new Error(`INVALID_RANDOM_DRAFT: ${detail}`), { code: 'INVALID_RANDOM_DRAFT' })
}

export function prepareRandomDraft(
  pool: NonNullable<Team['randomPool']>,
  draft: Draft,
  attacks: Map<string, Record<string, number>>,
  skills: ReadonlyMap<unknown, UnknownRecord>,
  marks: ReadonlyMap<unknown, UnknownRecord>,
) {
  const builds = pool.flatMap(entry => {
    const { species, element } = entry
    if (!element) invalid(species)
    const target = { element, elements: entry.elements }
    entry.resistances = [...attacks]
      .filter(([, row]) => (target.elements ?? [element]).reduce((n, type) => n * (row[type] ?? 1), 1) < 1)
      .map(([type]) => type)
      .sort()
    return (entry.sets ?? []).map(set => {
      const ids = new Set([species, set.preset, ...set.skills, set.ability, set.emblem])
      const types = new Set<string>()
      for (const id of set.skills) {
        const skill = skills.get(id)
        if (skill?.category !== 'Physical' && skill?.category !== 'Special') continue
        if (typeof skill.element === 'string' && attacks.has(skill.element)) types.add(skill.element)
      }
      const matches = (selector: Selector) => {
        if (typeof selector === 'string') return ids.has(selector)
        if ('allOf' in selector) return selector.allOf.every(id => ids.has(id))
        return (
          (!selector.element || hasElement(target, selector.element)) && selector.attacks.some(type => types.has(type))
        )
      }
      const rows = [...types].map(type => attacks.get(type)!)
      const counters = [...attacks.keys()].filter(target => rows.some(row => row[target] >= 2))
      set.draft = { counters: counters.sort(), offers: [], reliable: [], self: [], needs: [] }
      return { group: entry.group ?? species, preset: set.preset, matches, ...set.draft }
    })
  })
  const presets = new Set(builds.map(build => build.preset))
  for (const preset of draft.retain) if (!presets.has(preset)) invalid(preset)
  for (const rule of draft.conditions) {
    const { mark } = rule
    const config = marks.get(mark)?.config
    if (!isRecord(config) || (rule.relay && !config.transferOnSwitch)) invalid(mark)
    delete rule.mutexGroup
    if (typeof config.mutexGroup === 'string') rule.mutexGroup = config.mutexGroup
    const select = (kind: 'reliable' | 'optional' | 'relay' | 'benefitsFrom') => {
      const selected = new Set<(typeof builds)[number]>()
      for (const selector of rule[kind] ?? []) {
        if (typeof selector !== 'string' && 'attacks' in selector && selector.attacks.some(type => !attacks.has(type)))
          invalid(`${mark} ${kind} ${JSON.stringify(selector)}`)
        const matches = builds.filter(build => build.matches(selector))
        if (!matches.length) invalid(`${mark} ${kind} ${JSON.stringify(selector)}`)
        for (const build of matches) selected.add(build)
      }
      return selected
    }
    const reliable = select('reliable')
    const self = new Set([...reliable, ...select('relay')])
    const sources = new Set([...self, ...select('optional')])
    const groups = new Set([...sources].map(build => build.group))
    for (const build of sources) {
      build.offers.push(mark)
      if (reliable.has(build)) build.reliable.push(mark)
      if (self.has(build)) build.self.push(mark)
    }
    const recipients = [...select('benefitsFrom')].filter(
      build => groups.size > 1 || (groups.size === 1 && !groups.has(build.group)),
    )
    if (!recipients.length) invalid(mark)
    for (const build of recipients) if (!self.has(build)) build.needs.push(mark)
  }
}

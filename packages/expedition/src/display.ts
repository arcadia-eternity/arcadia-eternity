import type { ExpeditionContent } from './content'

type DisplayRow<P> = { id: string; presentation?: P }

// Use the same validated prototypes as the host. Only presentation references
// come from the installed catalog, never its combat values or localized rules.
export function expeditionDisplay<P extends { skills?: Record<string, unknown> }, S, M>(
  content: ExpeditionContent,
  installed: { species: readonly DisplayRow<P>[]; skills: readonly DisplayRow<S>[]; marks: readonly DisplayRow<M>[] },
) {
  const forms = [...content.fusions.values()]
  const species = forms.map(rule => {
    const art = installed.species.find(row => row.id === rule.mainline?.species)?.presentation
    const action = rule.mainline && art?.skills?.[rule.mainline.climax]
    return {
      ...content.index.getSpecies(rule.species),
      name: rule.name,
      presentation: art && { ...art, skills: action ? { [rule.climax]: action } : undefined },
    }
  })
  const skills = forms.map(rule => {
    const { effect: _effect, behaviors: _behaviors, ...move } = content.index.getSkill(rule.climax)
    return {
      ...move,
      name: rule.climaxName,
      description: rule.climaxDescription,
      presentation: installed.skills.find(row => row.id === rule.mainline?.climax)?.presentation,
    }
  })
  const marks = forms.map(rule => ({
    id: rule.openingMark,
    ...rule.trait,
    presentation: installed.marks.find(row => row.id === rule.mainline?.mark)?.presentation,
  }))
  return { species, skills, marks }
}

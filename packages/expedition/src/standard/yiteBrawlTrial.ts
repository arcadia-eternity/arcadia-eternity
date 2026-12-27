import type { ExpeditionContent } from '../content'
import { growthReport } from '../run/report'
import type { Journey } from '../run/state'

export const yiteBrawlGoal = 5
const form = 'pet_zhanyite'
const skill = 'skill_yitedaluandou'

export function winYiteBrawl(content: ExpeditionContent, c: Journey): Journey {
  const wins = Math.min(yiteBrawlGoal, (c.profile.yiteBrawlWins ?? 0) + 1)
  return unlockYiteBrawl(content, { ...c, profile: { ...c.profile, yiteBrawlWins: wins } })
}

// Check both when the match ends and when the player evolves their own Yite.
// The chip is recorded only on use. Borrowed fighters never enter the travelling party.
export function unlockYiteBrawl(content: ExpeditionContent, c: Journey): Journey {
  const { profile, run } = c
  if ((profile.yiteBrawlWins ?? 0) < yiteBrawlGoal) return c
  const family = content.forSpecies(form)
  if (!family?.trial.includes(skill)) return c
  const entry = profile.collection[family.id]
  if (!entry || entry.hidden.includes(skill)) return c
  const members = run.team.filter(m => m.species === form)
  if (
    !members.length &&
    !profile.itemDiscoveries?.includes('chip.' + form) &&
    !profile.history.some(record => record.team.some(m => m.species === form))
  )
    return c

  const unlock = { family: family.id, skill, wins: run.wins }
  const next = { ...run }
  if (run.unlock) next.otherUnlocks = [...(run.otherUnlocks ?? []), unlock]
  else next.unlock = unlock
  if (members.length && run.slotRules) {
    const report = run.report ?? { income: 0, tickets: {}, hatched: [], growth: [] }
    const growth = [...report.growth]
    for (const member of members) {
      const index = growth.findIndex(row => row.member === member.id)
      const row = growthReport(content, member, member, growth[index], [skill])
      if (index < 0) growth.push(row)
      else growth[index] = row
    }
    next.report = { ...report, growth }
  }
  return {
    ...c,
    profile: {
      ...profile,
      collection: { ...profile.collection, [family.id]: { ...entry, hidden: [...entry.hidden, skill] } },
    },
    run: next,
  }
}

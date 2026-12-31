import { GameRng } from '@arcadia-eternity/battle/engine'
import type { ExpeditionContent } from '../content'
import type { Campaign, Run } from '../run/state'
import type { RoadEvent } from '../world/events'
import { identity } from '../run/party'
import { invitePolicy } from './starPolicies'
import { soloStars } from './starRoster'

const invitations: Record<string, string> = {
  'star-shadow-community:pet_xingzhishouying': '「……汝的下一招，吾已看见。」',
  'star-shadow-community:pet_xingzhiquying': '「……尽汝之力，撼动此身。」',
  'star-shadow-community:pet_xingzhibiying': '「……此刃曾斩落流星。汝敢接么？」',
  'star-shadow-community:pet_xingzhizuying': '「……循吾足迹，追上来。」',
  'star-shadow-community:pet_xingzhibeiying': '「……汝这一击，吾将原样奉还。」',
  'star-shadow-community:pet_xingzhixinying': '「……听，星核正应和汝的心跳。」',
}

function collected(content: ExpeditionContent, profile: Campaign['profile'], species: string) {
  return !!profile.collection[content.forSpecies(species)!.id]
}

// Freeze the pair when the lineup is revealed. Capturing #57 must never reroll #58.
export function selectStarPair(content: ExpeditionContent, profile: Campaign['profile'], seed: string) {
  const { rare } = content.world!.story('stargazer')
  const remaining = rare.map((_, i) => i).filter(i => !collected(content, profile, rare[i].species))
  const rng = new GameRng(identity(seed, 'star-pair'))
  return remaining.length ? remaining[rng.nextInt(0, remaining.length - 1)] : rng.nextInt(0, rare.length - 1)
}

function inviteDue(run: Run) {
  if (!run.contracts || run.trialBooking || run.contract || run.wins < 31 || run.wins >= 56) return false
  // Reserve no space in the ordinary rare-event pool. If occupied, try the next open stop.
  const from = new GameRng(identity(run.seed, 'star-invitation')).nextInt(31, 49)
  return run.wins >= from
}

export const starInvitation: RoadEvent = {
  id: 'star-invitation',
  once: 'star-invitation',
  group: 'challenge',
  contracts: true,
  recruits: [...soloStars.keys()].map(species => ({ species, source: '星海陨影 · 第四至六章邀战' })),
  milestone: inviteDue,
  battle: () => ({
    policy: invitePolicy,
    history: { capacity: 512 },
    openingRage: 20,
    continueOnDefeat: true,
    defeatNotice: '邀战落败，回到原定野战',
  }),
  offer({ world, content, current: { run, profile }, openSlots, rng, camp }) {
    if (camp || openSlots[0] !== run.wins || !inviteDue(run)) return
    const { rare } = world.story('stargazer')
    const has = (species: string) => collected(content, profile, species)
    const [{ species, location }] = rng
      .shuffle([...rare])
      .sort((a, b) => Number(has(a.species)) - Number(has(b.species)))
    return {
      asRoute: true,
      title: '星海陨影',
      text: invitations[species],
      options: [
        {
          key: species,
          label: world.name(species),
          detail: '获胜可招募，落败回野战',
          contract: {
            stages: [
              {
                at: run.wins,
                title: world.name(species),
                detail: '星海陨影',
                location,
                roster: [species],
                recruit: species,
                challenge: true,
              },
            ],
          },
          apply: c => c,
        },
      ],
    }
  },
}

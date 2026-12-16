import { z } from 'zod'
import { createActionSession, defineAction, openActionWindow } from '../../systems'

interface Party {
  readonly starter: string
}
const setStarter = defineAction('starter', z.tuple([z.string()]), (_party: Party, id): Party => ({ starter: id }))
const unrelated = defineAction('other', z.tuple([]), (n: number) => n + 1)

export function checkInputs(party: Party) {
  const checkpoint = { window: 'setup', sequence: 0, state: party }
  const swap = defineAction('swap', z.tuple([z.int(), z.int()]), (party: Party, _a, _b) => party)
  const claim = defineAction('claim', z.tuple([]), (party: Party) => party)
  const session = createActionSession([setStarter])
  const reward = session.open(checkpoint, { actions: [swap, claim] })
  reward.execute(swap(1, 2))
  reward.execute(setStarter('b'))
  reward.execute(claim())
  const choosing = session.open(checkpoint, { disable: [setStarter] })
  // @ts-expect-error Skill reordering is only offered during preparation.
  choosing.execute(swap(1, 2))
  // @ts-expect-error A disabled shared action is excluded in this window.
  choosing.execute(setStarter('c'))
  // @ts-expect-error Reward-only actions do not leak into the next window.
  choosing.execute(claim())
  // @ts-expect-error A rule can only disable a shared action.
  session.open(checkpoint, { disable: [claim] })
  // @ts-expect-error The host state must match the phase's extra actions.
  session.open(checkpoint, { actions: [unrelated] })

  const input = openActionWindow(checkpoint, [setStarter], () => false)
  input.execute(setStarter('a'))
  // @ts-expect-error Unsupported actions cannot be submitted in this window.
  input.execute(unrelated())
  // @ts-expect-error The schema requires a member ID.
  input.execute(setStarter(1))
  // @ts-expect-error Direct submission must preserve the argument tuple.
  input.execute({ id: 'starter', args: [5] })
  // @ts-expect-error Definitions for unrelated state cannot be installed.
  openActionWindow(checkpoint, [unrelated], () => false)
}

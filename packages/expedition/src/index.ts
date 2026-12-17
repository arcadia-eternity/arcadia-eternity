import type { LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleMessageType, BattleStatus, type PlayerSelection, type playerId } from '@arcadia-eternity/const'
import type { SandboxBattleInput, SandboxEnvironment, WorkerBattleSystem } from '@arcadia-eternity/battle/sandbox'

export interface Artwork {
  portrait: string
  movie: string
  hash: string
}

export interface ExpeditionCatalog {
  revision: string
  names: Record<string, string>
  categories: Record<string, string>
  artwork: Record<string, Artwork>
}

export interface PreparedEncounter {
  catalog: ExpeditionCatalog
  environment: SandboxEnvironment
  create(input: SandboxBattleInput, signal: AbortSignal): Promise<WorkerBattleSystem | LocalBattleSystem>
}

const player = 'expedition-player-001' as playerId
const opponent = 'expedition-rival-0001' as playerId

// One deterministic encounter exercises both hosts before the campaign is authored.
const encounter = [
  { species: 'pet_didilan', skills: ['skill_shuipao', 'skill_ruodiangongji', 'skill_jiliuchuanji', 'skill_paida'] },
  { species: 'pet_xiuyier', skills: ['skill_lizhua', 'skill_huoyan', 'skill_fenlitupo', 'skill_tahuochongzhuang'] },
] as const

export async function startEncounter(host: PreparedEncounter, signal: AbortSignal) {
  const { catalog, environment } = host
  signal.throwIfAborted()
  if (catalog.revision !== environment.revision) throw new Error('远征内容版本不一致，请刷新')
  const players = encounter.map(({ species, skills }, i) => {
    const name = catalog.names[species]
    if (!name || !catalog.artwork[species] || skills.some(id => !catalog.names[id])) throw new Error('远征内容不完整')
    return {
      id: i ? opponent : player,
      name,
      team: [
        {
          name,
          species,
          skills,
          level: 20,
          nature: 'Hardy',
          gender: 'Male',
          evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
          ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        },
      ],
    }
  })
  const system = await host.create(
    {
      environment,
      players,
      controllers: { [opponent]: 'offensive' },
      options: { rngSeed: 'expedition-preview-1', timerConfig: { enabled: false } },
    },
    signal,
  )
  let outcome: '胜利' | '落败' | '平局' | undefined
  const moves: { user: string; name: string; category?: string }[] = []
  const off = system.BattleEvent(
    message => {
      if (message.type === BattleMessageType.BattleEnd) {
        const winner = message.data.winner
        outcome = winner === null ? '平局' : winner === player ? '胜利' : '落败'
      }
      if (message.type === BattleMessageType.SkillUse) {
        const id = message.data.baseSkill
        moves.push({ user: message.data.user, name: catalog.names[id], category: catalog.categories[id] })
      }
    },
    { viewerId: player },
  )
  function close() {
    off()
    void system.cleanup().catch(() => {})
  }
  signal.addEventListener('abort', close, { once: true })
  async function read() {
    await system.waitForPendingDecision()
    const state = await system.getState(player)
    const ended = state.status === BattleStatus.Ended
    if (ended) await system.waitForCompletion()
    const decision = ended ? undefined : await system.getDecision(player)
    signal.throwIfAborted()
    const sides = [player, opponent].map(id => {
      const owner = state.players.find(p => p.id === id)
      const pet = owner?.team?.find(p => p.id === owner.activePet)
      if (!owner || !pet) throw Error('无法读取出战精灵')
      return { pet, rage: owner.rage, art: catalog.artwork[pet.speciesID] }
    })
    const choices = (sides[0].pet.skills ?? []).map(skill => ({
      name: catalog.names[skill.baseId],
      rage: skill.rage,
      power: skill.power,
      selection: decision?.selections.find(s => s.type === 'use-skill' && s.skill === skill.id),
    }))
    return {
      sides,
      choices,
      window: decision?.window,
      turn: state.currentTurn + 1,
      pass: decision?.selections.find(s => s.type === 'do-nothing'),
      moves: moves.splice(0),
      result: ended ? (outcome ?? '战斗结束') : undefined,
    }
  }
  try {
    signal.throwIfAborted()
    await system.ready()
    const initial = await read()
    return {
      initial,
      async submit(selection: PlayerSelection, window: string) {
        signal.throwIfAborted()
        await system.submitAction(selection, window)
        return read()
      },
    }
  } catch (error) {
    if (!signal.aborted) {
      signal.removeEventListener('abort', close)
      close()
    }
    throw error
  }
}

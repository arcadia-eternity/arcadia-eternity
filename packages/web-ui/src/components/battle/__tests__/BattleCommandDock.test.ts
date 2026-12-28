import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { BattlePhase, BattleStatus, type PetMessage, type playerId } from '@arcadia-eternity/const'
import { PanelState, useBattleCommands } from '@/composition/battle/useBattleCommands'
import { useBattleStore } from '@/stores/battle'
import BattleCommandDock from '../BattleCommandDock.vue'

vi.mock('i18next', () => ({ default: { on: vi.fn(), t: (key: string) => key } }))

it('keeps the bench open through doubles startup and switches panels for the next actor and forced replacement', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useBattleStore()
  const player = 'player' as playerId
  const pets = ['front', 'rear', 'reserve'].map(id => ({ id, name: id, currentHp: 20 }) as PetMessage)
  const [front, rear, reserve] = pets
  const activePets = [front, rear].map(({ id }) => ({ id, rage: 20, maxRage: 100 }))
  store.playerId = player
  store.battleState = {
    currentTurn: 1,
    currentPhase: BattlePhase.SelectionPhase,
    status: BattleStatus.OnBattle,
    marks: [],
    players: [
      { ...activePets[0], id: player, name: player, activePet: front.id, activePets, team: pets, teamAlives: 3 },
    ],
  }
  const animating = ref(true)
  const offer = (actor: PetMessage) => {
    store.availableActions = [{ type: 'switch-pet', player, actor: actor.id, pet: reserve.id }]
  }
  offer(front)
  const dock = mount(
    {
      setup() {
        const commands = useBattleCommands({
          animating,
          battleEntered: ref(true),
          isReplayMode: ref(false),
          isSpectatorMode: ref(false),
          selfDisconnected: ref(false),
        })
        return () =>
          h(BattleCommandDock, {
            actingPet: commands.actingPet.value,
            replacing: commands.replacing.value,
            panel: commands.panelState.value,
            onPanel: panel => {
              commands.panelState.value = panel === 'pets' ? PanelState.PETS : PanelState.SKILLS
            },
            skills: [],
            pets,
            waiting: store.waitingForResponse,
            spectator: false,
            training: false,
            canWait: false,
            canSurrender: true,
            skillAvailable: commands.isSkillAvailable,
            petSelectable: commands.isPetSelectable,
            modifier: commands.getSkillModifierInfo,
            effectiveness: commands.getTypeEffectiveness,
          })
      },
    },
    {
      global: {
        plugins: [pinia],
        stubs: {
          GameSettings: true,
          BattleSkinToggle: true,
          BattleLogPanel: true,
          PetButton: { props: ['pet', 'disabled'], template: '<button :disabled="disabled">{{ pet.name }}</button>' },
        },
      },
    },
  )
  const switchTab = dock.get('[aria-label="switch"]')
  const fightTab = dock.get('.battle-dock__tabs button')
  const reserveButton = dock.findAll('.battle-dock__pets button')[2]
  await switchTab.trigger('click')
  expect(switchTab.attributes('aria-pressed')).toBe('true')
  expect(reserveButton.attributes('disabled')).toBeDefined()
  animating.value = false
  await nextTick()
  expect(switchTab.attributes('aria-pressed')).toBe('true')
  expect(reserveButton.attributes('disabled')).toBeUndefined()
  expect(dock.text()).toContain('行动 · front')

  // A fresh state projection can replace the actor object during the same prompt.
  store.battleState.players[0].team = pets.map(pet => ({ ...pet }))
  await nextTick()
  expect(switchTab.attributes('aria-pressed')).toBe('true')

  store.waitingForResponse = true
  await nextTick()
  offer(rear)
  store.waitingForResponse = false
  await nextTick()
  expect(dock.text()).toContain('行动 · rear')
  expect(fightTab.attributes('aria-pressed')).toBe('true')

  store.battleState.currentPhase = BattlePhase.SwitchPhase
  store.battleState.players[0].team[1].currentHp = 0
  await nextTick()
  expect(dock.text()).toContain('补位 · rear')
  expect(switchTab.attributes('aria-pressed')).toBe('true')
  expect(fightTab.attributes('disabled')).toBeDefined()
  dock.unmount()
})

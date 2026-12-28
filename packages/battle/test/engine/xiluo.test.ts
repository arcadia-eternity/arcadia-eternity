import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle, waitTurn } from './original-pet-battle'

const armed = 'skill_salunjunhuo'
const emblem = 'mark_emblem_daodan'
const rapid = 'skill_guanxinglianshe'
const slug = 'skill_hejindantou'
const sweep = 'skill_yazhisaoshe'
const critical = 'skill_zhimingsaoshe'
const shotgun = 'skill_jujisandan'

function active(pet: Pet, id: string) {
  return pet.marks.filter(mark => mark.baseId === id && mark.isActive)
}

function raiseHp(pet: Pet) {
  pet.attributeSystem.updateBaseValue('maxHp', 10000)
  pet.currentHp = pet.stat.maxHp
}

it.each([undefined, emblem])('萨伦军火命中后暗金只免属性技能费用，导弹只免攻击费用（%s）', equipped => {
  const { battle, owner, opponent, use } = petBattle('pet_xiluo', [armed, 'skill_junhuo', sweep], equipped)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.149)
  raiseHp(opponent.activePet)
  use(armed, owner, false)
  expect(use('skill_junhuo').rage).toBe(10)
  expect(use(sweep).rage).toBe(15)
  expect(use(armed).rage).toBe(10)
  const hp = owner.activePet.currentHp
  expect(use('skill_junhuo').rage).toBe(0)
  expect(owner.currentRage).toBe(owner.maxRage)
  expect(owner.activePet.currentHp).toBe(hp)
  expect(use(sweep, owner, false).rage).toBe(equipped ? 0 : 15)
  expect(owner.currentRage).toBe(owner.maxRage - (equipped ? 0 : 15))
  random.mockReturnValue(0.15)
  expect(use('skill_junhuo').rage).toBe(10)
  expect(use(sweep).rage).toBe(15)
})

it('压制扫射只在命中后降速，致命扫射加60个百分点，狙击散弹独立判定回复和固伤', () => {
  const { battle, owner, opponent, use } = petBattle('pet_wuzhuangxiluo', [armed, sweep, critical, shotgun])
  const self = owner.activePet
  const foe = opponent.activePet
  raiseHp(foe)
  self.currentHp = 100
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.2)
  expect(use(critical).critRate).toBe(self.stat.critRate)
  use(shotgun)
  expect(self.currentHp).toBe(100)
  use(sweep)
  use(armed)
  use(sweep, owner, false)
  random.mockReturnValue(0.6)
  use(sweep)
  expect(active(foe, 'stat_stage_spe_down')).toHaveLength(0)
  random.mockReturnValue(0.599)
  use(sweep)
  expect(active(foe, 'stat_stage_spe_down')[0]?.stack).toBe(1)
  expect(use(critical)).toMatchObject({ critRate: self.stat.critRate + 60, crit: true })

  random.mockReturnValue(0.3)
  use(shotgun)
  expect(self.currentHp).toBe(100)
  const before = foe.currentHp
  random.mockClear().mockReturnValue(0.299)
  const cast = use(shotgun)
  // 暴击、伤害浮动、回血和军火固伤各抽取一次。
  expect(random).toHaveBeenCalledTimes(4)
  expect(self.currentHp).toBe(150)
  expect(before - foe.currentHp).toBe(cast.damageSummary!.totalHpLoss + 60)
})

it.each([false, true])('萨伦军火每次命中独立判定30%%固伤，落空不附伤（合并 %s）', combineMultihitPower => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_jijiaxiluo',
    [armed, 'skill_chongci', rapid],
    undefined,
    undefined,
    [],
    undefined,
    { combineMultihitPower },
  )
  const foe = opponent.activePet
  raiseHp(foe)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use(armed)
  use('skill_chongci')
  use('skill_chongci')
  const extraDamage = (roll: number, hit: boolean) => {
    random.mockReturnValue(roll)
    const before = foe.currentHp
    const cast = use(rapid, owner, hit)
    expect(cast.multihitResult).toBe(3)
    expect(cast.landedHitCount).toBe(hit ? (combineMultihitPower ? 1 : 3) : 0)
    return before - foe.currentHp - cast.damageSummary!.totalHpLoss
  }
  expect(extraDamage(0, false)).toBe(0)
  expect(extraDamage(0.3, true)).toBe(0)
  expect(extraDamage(0.299, true)).toBe(combineMultihitPower ? 60 : 180)
  if (!combineMultihitPower) {
    // 第一击依次判定暴击、伤害浮动、军火，只有后两击触发军火。
    random.mockReturnValueOnce(0.5).mockReturnValueOnce(0.5).mockReturnValueOnce(0.3)
    expect(extraDamage(0.299, true)).toBe(120)
  }
})

it('惯性连射只计自身速度强化，合金弹头累计对手不同能力的强化，均封顶三击', () => {
  const { battle, opponent, use } = petBattle(
    'pet_jijiaxiluo',
    [rapid, slug, 'skill_junhuo', 'skill_chongci'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_jijiaxiluo', skills: ['skill_junhuo', 'skill_chongci'] }],
  )
  raiseHp(opponent.activePet)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.951)
  expect(use(rapid, undefined, null).hitResult).toBe(false)
  random.mockReturnValue(0.949)
  use('skill_junhuo')
  for (const hits of [1, 2, 3, 3]) {
    expect(use(rapid, undefined, null).landedHitCount).toBe(hits)
    expect(use(slug).landedHitCount).toBe(hits)
    use('skill_chongci')
    use(hits === 1 ? 'skill_junhuo' : 'skill_chongci', opponent)
  }
})

it('萨伦军火不叠加，快照恢复和换场后仍对原持有者生效，后备已有特性和纹章', async () => {
  const { battle, use } = createPetBattle('pet_wuzhuangxiluo', [armed, critical], emblem, undefined, [
    { species: 'pet_xiluo', skills: ['skill_junhuo'], emblem },
  ])
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  let checkpoint: unknown
  try {
    await battle.waitForInputReady()
    vi.spyOn(battle, 'random').mockReturnValue(0.5)
    use(armed)
    use(armed)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }

  const restored = restorePetBattle(checkpoint)
  try {
    const player = restored.playerA
    for (const pet of player.team) {
      expect(active(pet, 'mark_ability_anjin')).toHaveLength(1)
      expect(active(pet, emblem)).toHaveLength(1)
    }
    raiseHp(restored.playerB.activePet)
    const self = player.activePet
    waitTurn(restored)
    expect(active(self, 'mark_salunjunhuo').map(mark => mark.stack)).toEqual([1])
    expect(use(critical, player).critRate).toBe(self.stat.critRate + 60)
    for (const pet of [player.team[1]!, self]) {
      const swap = new SwitchPetContext(new TurnContext(restored), player, pet)
      expect(restored.phaseManager.run(new SwitchPetPhase(swap)).success).toBe(true)
      expect(active(self, 'mark_salunjunhuo').map(mark => mark.stack)).toEqual([1])
      expect(active(player.team[1]!, 'mark_salunjunhuo')).toHaveLength(0)
    }
    expect(use(critical, player).critRate).toBe(self.stat.critRate + 60)
  } finally {
    await restored.cleanup()
  }
})

# 战斗指南

战斗引擎以 Battle、Player、Pet、Skill、Mark 和 Phase 领域对象组织战斗，提供同步响应值、可恢复 RNG、TypeScript 效果和宿主适配。文档导航见 [docs 目录](../README.md)。

## 从哪里开始

| 工作                         | 文档                             | 实现入口                                        |
| ---------------------------- | -------------------------------- | ----------------------------------------------- |
| 修改官方数据、效果及目录归属 | [内容结构](content-structure.md) | `packs/base/pack.json`、`packs/base/src/`       |
| 编写效果与配置参数           | [效果编写](effect-authoring.md)  | `packages/battle/src/engine/content/authoring/` |
| 在宿主中创建对战             | [宿主接入](native-hosts.md)      | `packages/battle/src/host/`                     |
| 伤害计算、延迟与响应         | [伤害结算](damage-resolution.md) | `packages/battle/src/engine/phase/damage.ts`    |
| 保存、恢复及续战             | [快照](snapshots.md)             | `packages/battle/src/engine/snapshot.ts`        |
| 战斗行为与回归               | [行为约定](compatibility.md)     | `packages/battle/test/engine/`                  |

公共内核入口为 `@arcadia-eternity/battle/engine`，宿主接口为 `/host`，作者 API 为 `/authoring`。默认 battle 包入口也导出内核。服务端新对战、浏览器本地/P2P 构造和 CLI 本地对战使用原生入口，具体选择与恢复规则见宿主指南。

官方行为直接维护 `packs/base/src/effects/` 中的 TypeScript，Species、Skill、Mark 元数据按 manifest 读取 YAML。

## 战斗初始化

宿主用 `BattleOptions.opening` 描述开局。下面的例子假设内容目录已定义 `banner`、`weather` 和 `ward`，其中 `ward` 是限时印记。

```ts
const reserve = playerA.team[1]
const battle = content.createBattle(playerA, playerB, {
  rngSeed: 'stage-1',
  opening: {
    players: {
      [playerA.id]: { activePet: reserve.id, rage: 40, marks: [{ baseId: 'banner', stack: 2 }] },
    },
    pets: {
      [reserve.id]: { hp: { ratio: 0.6 }, marks: [{ baseId: 'ward', duration: 3 }] },
      [playerB.activePet.id]: { hp: 100 },
    },
    marks: [{ baseId: 'weather' }],
  },
})
```

- `players` 和 `pets` 分别使用玩家和精灵实例 ID。Web 本地入口 `createSandboxWebBattleSession` 会将传入的精灵 ID 映射为本场 ID，引用的 ID 必须唯一。玩家自行提交的队伍和选招不提供开局配置。
- 选队时用 `activePet` 作为默认首发，最终以选队结果为准。未入选精灵的配置不生效。`hp` 接受不超过最大体力的正整数，或大于 0 且不超过 1 的比例，按最大体力四舍五入，至少为 1。`rage` 接受 0 到怒气上限之间的整数。
- 初始印记按 `baseId` 从本场目录解析。直接用底层 `createBattle` 时，第五个参数可传印记查询函数。`stack`、`duration` 和已声明的 `params` 均可省略。每个持有者最多指定 64 个初始印记，禁止重复、互斥冲突和超出层数上限。永久印记不能指定有限时长。
- 选队结束后设置体力、怒气、首发并挂载印记。首条 `BattleStart` 状态包含这些值，随后按挂载顺序执行各印记的 `OnMarkCreated`，再执行全场 `OnBattleStart`。初始赋值不会产生伤害、治疗、怒气变化或 `MarkApply`，也不触发 `OnBeforeAddMark` 和 `OnAnyMarkAdded`。创建效果实际引起的变化正常结算。
- 开战前的快照保存待应用的配置，战中快照只恢复已生效的状态。恢复战斗不会重新执行开局效果。

## 双精灵对战（实验性）

在环境编辑器的「对战机制 → 对战模式」选择「单打」或「双打」，保存并应用环境。未声明模式时沿用单打。官方默认环境、120 资质环境和随机对战环境均为单打。若要启用双打，请在自定义环境中设置。

在网页的「人机对战」中选择已应用的双打环境，从个人编队中给双方选队。随机队伍环境沿用环境抽取规则。金色头像框和指令栏标出当前要操作的精灵。选完前排会自动切换到后排，同一回合内已提交的行动无法撤回。

用内容目录创建战斗时传入 `format: 'doubles'`。每方携带 2 到 6 只存活精灵，默认前两只出战，队首在前。指定 `opening.players[id].activePet` 后，该精灵在前，队伍中其余精灵的第一只在后。开局的 `rage` 分别赋给两个出战位置。未指定 `format` 时仍是单打，即使每方都有两只精灵。

```ts
const battle = content.createBattle(playerA, playerB, {
  format: 'doubles',
  rngSeed: 201,
  timerConfig: { enabled: false },
})
const running = battle.startBattle()
await battle.waitForInputReady()

// 示例演示首回合。每次提交后重新取选项，保留选项中的 actor。
for (const player of [playerA, playerB]) {
  for (const pet of player.activePets) {
    const options = battle.getAvailableSelection(player.id)
    const move =
      options.find(choice => choice.type === 'use-skill' && choice.actor === pet.id) ??
      options.find(choice => choice.type === 'do-nothing' && choice.actor === pet.id)
    if (!move || !battle.setSelection(move)) throw new Error('输入已过期或该精灵没有合法行动')
  }
}
await battle.waitForInputReady()
// 后续回合重复选招。战斗结束后 await running 并调用 battle.cleanup()。
```

- `player.activePets` 按前后排列出存活精灵，`activePet` 指向前排。状态中的 `players[i].activePets` 包含每只出战精灵的 ID、怒气及上限。精灵单独支付技能消耗、获得受伤和命中奖励、结算回合回怒。
- 双方可交错提交。每方先选前排，再选后排。技能、待机和换宠选项都用 `actor` 绑定出战精灵实例 ID。两只选完才停止该玩家的计时，超时只补足缺少的行动。可以在部分提交后保存和恢复。
- 所有行动共用一条队列，按先制和速度排序。同优先级同速暂按 A 方前后排、B 方前后排的入队顺序。技能通过检查后，使用者和本次实际受招的对方精灵各自移到主位。位置变化不触发换宠效果，怒气随精灵移动。对敌技能在出手时默认取对方当前主位，对己技能仍指向使用者。
- 主动换宠占用该精灵的行动，在技能前执行。`switch-pet` 的 `pet` 是换入精灵 ID。同一只后备不能同时填两个位置。双方锁定前不会揭示换入对象。主动换宠和补位暂沿用单打的折损规则，通常保留被换下者怒气的 80%，向下取整。飞旋阵只保护持有者的换宠，搭档的怒气不变。
- 已倒下的精灵跳过行动。技能结算中前排倒下时，立即判定倒下并中断对它的连击。双方在 `SkillUseEnd` 效果全部结算后才由存活的搭档接替前排。独立追击重新选取主位，锁定原目标的追击在目标倒下后跳过。技能外的伤害导致前排倒下时，搭档立即升位。回合结束后，有后备的一方在 `BattlePhase.SwitchPhase` 补位。按 `player.decisionPets` 的顺序，为每个可填补的空位提交一个 `switch-pet`。两只都倒下且只剩一只后备时，仅补前排。补位不消耗下回合行动，击破方没有额外换宠机会。全队倒下才判负。
- 首回合使用开局怒气。之后在双方完成补位、下一轮选招前，每只在场精灵各自获得回合怒气（默认 15 点）。从补位快照恢复会在补位后结算，从选招快照恢复不重复回怒。
- 精灵自身行动计时在持有者行动时推进，玩家和施加方计时每回合只在该方首次行动时推进一次。
- 双打环境可用于本地人机、服务器对战和房主运行的对战。双打不支持战前团队选择和训练面板。
- 注册回合行动默认仅限单打。显式声明 `doubles: 'team'` 的行动可用于双打，只在本方每回合的第一次选招时提供，提交后占用全队当回合的行动。远征野战的胶囊投掷使用这条规则。
- 联机协议保持兼容。新版通过 `GET /api/v1/environments?doubles=1` 获取双打环境。普通目录请求只返回单打环境，省略 `format`。双打双方须在环境准备完成后声明 `doubles: true`，每次行动带上 `actor`。同一玩家的两次指令共用决策窗口。

### 双打怒气效果

- 用 `targets.ownerPet` 读写持有者的 `currentRage` 和 `maxRage`。玩家的同名字段指向当前主位。换入效果看 `switchInPet`，怒气事件中的 `pet` 是实际收支者，`target` 是玩家。
- 对敌技能的命中效果用 `targets.skillTarget`。即使击倒目标，削怒、同步怒气等后续效果仍结算在原受招者身上，剩余怒气参与补位折损。受击反制用 `targets.damageOriginPet`。
- 「双方」通常指使用者和本次受招者。对己技能涉及对手时（如投降、挑衅），以及回合末比较怒气时，取敌方当前主位。孤高、艳丽按敌方阵营分别拦截每只精灵的对应回怒。
- 以自然回怒次数计时的回合印记加 `duration:turn-rage` 标签，双打在补位和自然回怒后再扣除持续时间。普通回合印记仍在回合结束时计时。
- 由目标印记提供的条件耗怒预览加 `rage:target-preview` 标签。双打选招只计算敌方主位提供的预览，出手时由技能的 `BeforeUseSkillCheck` 检查实际受招者并决定消耗。例如热浪来袭锁定后，对方换成没有烧伤的精灵，出手时仍须支付正常消耗。

### 原客户端依据与待核实项

- **站位与选招**。客户端 `Fighter.getFighterTargetPosition` 和 `DoubleFightStatusPanel` 将主位放在外侧，副位靠近中央。画面中主位较低，副位按舞台中心缩放至 55%。网页按 1600 × 900 画布调整偏移。`ArenaUIController.startSelectOperate` 依次操作主副位，选招箭头指向当前精灵。选招本身不交换站位。
- **攻击**。`UseSkillCMD` 只发送技能 ID，回包指定攻防双方。`FightTurnResultParser.updateMainPosition` 先处理受招者，再处理出手者，等换位完成才播放攻击。`FighterTeam.changeMainSubPosition` 不改怒气。默认打当前主位是结合[双子之门第 37 关实战](https://news.4399.com/gonglue/seer2/xinde/201207-03-173122.html)作出的推断，客户端没有原服选目标代码。
- **换宠与回怒**。`UseChangeCMD` 仅发送换入精灵的捕获时间标识。`Processor_15` 和 `Processor_17` 按主副位读取精灵标识及服务器给出的怒气，`DoubleModeChange` 直接采用该值。`FightController.turnParseEnd` 先执行待处理的 PVP 阵容通知，战斗继续时 `startNextTurn` 给在场主副位各加 15 点，再开始选招。`FighterInfo.fightAnger` 限制在 0 至 100。原始状态表的飞旋阵（3217）提到换宠折损，未给出比例。普通换宠的基数、折损比例和倒下补位是否同样折损仍待核实。`NewFightControlPanel.changeTeam` 中设为 20 的分支对应 `Processor_19` 更换额外队伍成员并回满体力，不能推及普通双打换宠。
- **人数**。`FightMode` 的邀请双打为 107，`FighterPanel` 有六个显示位。双子之门的 `BinaryDoorStartPanel` 明确限定出战两只。邀请双打的原服携带上限、补位选择方式仍未知，六只与手动补位是本地扩展。可用[双打测试](../../packages/battle/test/engine/doubles.test.ts)复核引擎行为。

## 阵营印记

当前每位玩家代表一个阵营。`Player.marks` 随队伍保留，换宠时不移除或转移。内容可在印记定义顶层声明 `scope: player`、`scope: pet` 或 `scope: battle` 来限制挂载对象。未指定时沿用通用印记规则。护盾和能力等级印记不能挂在玩家上。

```ts
const grantBanner = targets.selfPlayer.apply(ops.addMark(banner, { stack: 1 }))
const rally = targets.selfTeam.apply(ops.addAttributeModifier('accuracy', 'delta', 10))
```

阵营印记的 `targets.selfPlayer` 指向持有者，`selfActive` 每次查询当前首发，`selfTeam` 包含后备成员，`ownerPet` 为空。`ownerMarks` 读取实际持有者的印记，`selfPlayerMarks` 和 `opponentPlayerMarks` 分别查询双方阵营。`playerAction` 时钟的 `bind: owner` 按该玩家的行动计时。`petAction` 的 `bind: owner` 要求持有者为精灵。

双方都能在 `BattleState.players[i].marks` 看到阵营印记，空列表可省略。印记施加、更新、过期和销毁消息中，`targetPlayerId` 指明所属玩家，兼容字段 `target` 为 `'battle'`。仅有 `target: 'battle'` 时表示战场印记。初始印记从开局状态读取。

## 印记归因

印记状态和 `MarkApply`、`MarkUpdate` 中的 `mark.appliedBy` 可包含施加阵营与精灵。仅在能关联已公开的 `SkillUse` 时，消息才携带 `skillId`、`skillInstanceId` 和 `skillSequenceId`。`history.query(BattleMessageType.MarkApply).from(petId)` 查询该精灵新施加的印记。刷新和计时更新不算新的施加。

选择[按施加者结算](effect-authoring.md#印记施加者)的印记伤害保留印记实例作为 `source`，用 `actorId` 表示施加精灵。原技能消息还在历史中时，引擎和客户端都可通过 `history.findCause(defeat.sequenceId, BattleMessageType.SkillUse)` 从击败事件追溯原始施放。旧回放和缺少来源的印记可能无法追溯。

## 查询和订阅战斗事件

引擎、客户端和已打开战斗的 Web store 都用 `on(type, listener)` 订阅当前视角的 `BattleMessage`。返回的函数用于取消订阅。只订阅实时消息不会开启历史记录。

```ts
const stop = battle.on(BattleMessageType.Damage, hit => {
  console.log(hit.data.hpLoss, hit.data.result?.shieldAbsorbed)
})
stop()
```

实时对战首次读取 `.history` 时开始记录，之前收到的消息不会补录。启用后，消息先入历史再通知，回调里可以查到当前消息。历史省略 `stateDelta`，保留当前视角的消息数据。以下客户端成就在本回合第一次观察到单次损血达到 100 点时触发。

```ts
const history = client.history
const stop = client.on(BattleMessageType.Damage, hit => {
  if (hit.turn === undefined || (hit.data.hpLoss ?? 0) < 100) return
  const hits = history.query(BattleMessageType.Damage).during(hit.turn)
  if (hits.where(message => (message.data.hpLoss ?? 0) >= 100).count() === 1) notify()
})
```

`battle.registerListener(callback)` 和 `client.on('battleEvent', callback)` 仍可接收原始消息流。客户端的按类型订阅会跳过同场已处理的序号。命中段、印记叠层和消耗等过程由对应的 `Context` 和 `EffectTrigger` 处理。统计命中数可查 `SkillUseEnd.data.landedHitCount`。

- **引擎**需要整场历史时，在创建战斗时传入 `history: true` 或 `history: { capacity: 4096 }`。启用后，战斗快照会保存已有历史。
- **玩家**只能查询收到的公开消息。选招请求等控制消息可订阅，在历史中只参与序号检查。`findParent` 沿 `parentSequenceId` 查询上级消息。引擎的 `findCause` 还可以通过延迟伤害的结算来源追溯原技能。
- **分页**默认保留最近 4096 条。`read({ after, limit })` 用上一页最后一条消息的 `sequenceId` 续读。序号从 0 开始，`droppedThrough` 为 -1 表示尚未淘汰带序号的消息。旧消息缺少序号时仍可查询和订阅，无法用序号定位。
- **完整性**中途开始、序号缺失或记录被淘汰时，`complete` 为 `false`。旧消息缺少的 `hpLoss`、`spent`、`actualAmount` 保持未知。示例只判断当前可见记录，要求全场首次或全场零次的成就还需检查历史完整性和所需字段。
- **回放**跳转时用 `rebuild` 静默重建截至该快照的历史，继续播放时才通知订阅者。重复播放同一段仍会触发通知，持久成就应按战斗和成就去重。

## 验证

先构建 workspace 依赖；包公共入口指向 `dist`。常用检查如下，完整门禁以[战斗与宿主工作流](../../.github/workflows/battle-baseline.yml)为准。

```sh
pnpm build:package
pnpm typecheck:battle
pnpm lint:battle
pnpm test:battle
pnpm typecheck:effect-authoring-design
pnpm test:effect-authoring-design
pnpm verify:battle-hosts
pnpm verify:battle-native
pnpm verify:battle-native-pack
```

测试并行方式、局部运行和 CI 触发范围见[战斗测试性能说明](testing-performance.md)。

## 验收边界

原生入口已接入各宿主；逐效果的行为及依赖闭包验收、完整私房联机恢复仍需分别完成。npm 内容包、固定环境和作者 API 各有独立合同；代码在管理员批准的 Node／Electron／CLI 宿主执行，网页只消费公开目录与资源。可信 TypeScript 回调具有宿主进程权限。快照支持的等待点与实时资源恢复范围见快照指南。

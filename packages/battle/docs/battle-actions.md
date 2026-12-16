# 本地 Action 实验

`Action` 描述玩家或代理可以发起的一次操作。远征和战斗使用同一个 [defineAction](../src/systems/action.ts)。输入通过校验后立即执行。当前阶段何时结束，以及是否需要后续结算，由宿主决定。

| 操作         | 提交时发生什么           | 何时结束等待           |
| ------------ | ------------------------ | ---------------------- |
| 远征调整首发 | 更新队伍状态             | 继续等待               |
| 远征领取奖励 | 应用奖励，清除待领奖状态 | 窗口完成条件满足       |
| 战斗选招     | 写入玩家选择             | 双方锁定后开始回合结算 |
| 战斗投降     | 直接结束对局             | 立即结束，取消后续出招 |

## 定义和输入

`defineAction(id, input, execute, rules?)` 接受稳定 ID、参数元组的解析器和执行函数。第四个参数可传候选生成函数，也可传 `{ options, canExecute }`。调用定义生成一份 `{ id, args }` 数据。

- `options` 给界面或 AI 提供候选。选队只给出默认阵容，玩家仍可指定另一只合法首发。远征整备可以完全省略候选。
- `canExecute` 在参数解析后检查当前状态。请把会使操作非法的条件写在这里，保持判断无副作用。窗口查询不会试跑执行函数，也不会记日志。
- `execute` 在提交时重新解析和检查，再执行操作。回放走同一路径。注册到回合的 `defineBattleAction` 还要求选项有明确的身份，让印记能逐项禁用。

```ts
const setStarter = defineAction('set-starter', z.tuple([z.string()]), lead, {
  canExecute: (run, id) => run.team.some(pet => pet.id === id),
})
const surrender = defineAction('surrender', z.tuple([]), (player: Player) => {
  player.battle!.abandonPlayer(player.id)
})
```

## 决策窗口

战斗和远征共用 [ActionWindow](../src/systems/actionWindow.ts)。宿主提供接收输入的函数和完成条件。窗口在打开时和每次接受输入后检查完成条件，满足时立即关闭。关闭后 `submit` 返回 `false`，即使等待 `done` 的阶段还没恢复执行，后到的输入也无法覆盖已提交的操作。宿主也可以主动调用 `close()` 结束等待。

- 开战前，[NativeTeamSelection](../src/host/team-selection.ts) 通过同一个窗口接收玩家选队、AI 和超时默认选择。双方确认后才应用阵容和首发。只展示队伍时直接采用默认阵容。投降或取消会关闭窗口，未完成的选队不会改变阵容。
- 回合内，[BattleDecisions](../src/engine/battleDecisions.ts) 校验玩家、技能和选项身份，执行对应的 [Action](../src/engine/phase/battleActions.ts)。选招等双方完成，换宠只等需要提交选择的玩家。投降可以提前结束等待。
- 远征实验用 `openActionWindow` 在通用窗口上管理操作定义、状态、序号和重放。它可以接连处理多次整备操作。

战斗窗口先接收输入，再启动计时、调用 AI 和发送提示。这样消息监听器可以立即提交。提示处理完仍有玩家待选时，`waitForInputReady()` 才报告新的稳定输入点。快照保存已提交的选择和输入记录。恢复时重建窗口，沿用已有选择和计时状态，不重复发出提示。

选队、选招和换宠中，每方确认后查询返回空列表，重复提交不会改变选择、计时或记录。等待对方期间仍可投降。训练面板可以显式替换 AI 的计划，原有记录随之更新。

接入方通过 `IBattleSystem.getAvailableSelection` 查询选项，直接提交返回的对象时会沿用查询时的窗口标识。复制、重建或传输对象时要单独传递标识。宿主通过 `getDecision(playerId)` 同时获取 `{ turn, window, selections }`，可以用 `canExecute(selection, window)` 预检。按日志驱动多轮输入时，每次通过 `waitForPendingDecision()` 等待稳定窗口，再调用 `submitAction(selection, window)`。结算中收到的输入会被拒绝。

窗口标识在同一方确认前后以及存档恢复后保持一致，能区分同一回合的换宠和选招。联机客户端从选项响应读取 `window`，提交时原样带回 `expectedWindow`，重试复用同一个请求。旧客户端和旧回放可以省略该字段，此时无法识别同回合同样合法的过期输入。

远征记录 `{ window, sequence, id, args }`。开战前提交的选队由宿主通过 `onInputAccepted` 通知记录方，待选状态保存在宿主快照中。开战后的输入由引擎记录为 `BattleActionRecord`。内容创作 API 中的 `Action<Trigger>` 继续表示效果回调。

## 哪些选择会消耗回合

| 玩家提交的选择         | 当前窗口处理                               | 普通回合如何结算                                  |
| ---------------------- | ------------------------------------------ | ------------------------------------------------- |
| 使用技能               | 锁定技能实例和目标规则                     | `SkillPhase` 在执行时解析实际目标，检查怒气并支付 |
| 主动换宠               | 锁定换入的精灵                             | `SwitchPetPhase` 在普通技能之前执行               |
| 强制补位、击破奖励换宠 | 换宠窗口直接执行或放弃奖励                 | 不额外占用一个普通回合行动                        |
| 联合选择换宠和技能     | 先处理补位，再将已锁定的技能或跳过带入回合 | 只排入一次后续行动，保留现有的失效处理            |
| 普通回合待机           | 锁定本次跳过                               | 保留行动时钟，不创建虚构的技能或换宠事件          |
| 投降、选队             | 由对应流程直接处理                         | 不进入回合排序                                    |
| 捕捉（测试示例）       | 锁定可捕捉的具体精灵                       | `CapturePhase` 校验该精灵仍在场，再处理消耗和判定 |

同一个 `switch-pet` 在不同窗口的含义由规则决定。强制补位可以复用换宠阶段。消耗普通行动的换宠仍要进入回合排序。联合选择也可能锁定一次这样的主动换宠。窗口负责解释选择，普通回合只接收解释后的行动。

## 从选择到结算

[TurnPhase](../src/engine/phase/turn.ts) 在双方完成选择后才创建结算阶段。普通技能和换宠由战斗流程处理，扩展回合行动通过 `defineBattleAction` 关联额外的 `prepare` 函数。通用 Action 不依赖 Phase。同步阶段公开只读的 `event` 引用，供排序和回合查询使用。

1. **列举选项**时不扣资源、不抽随机数，也不读取对手未公开的选择。引擎先汇总候选，再应用 `OnDetermineSelections`。玩家和 AI 从同一批合法选项中提交，超时处理仍采用明确的默认策略。
2. **提交选择**时检查当前窗口、玩家和完整选项身份，只记录被接受的输入。技能消耗、命中率、捕捉概率等预览值不能作为结算依据。
3. **准备行动**发生在双方锁定之后。每个行动只创建一次阶段。引擎按原有次序对技能触发 `BeforeSort`，按换宠优先、优先级、速度排序，保留同速顺序。阶段构造期间不运行初始化钩子，不支付代价。
4. **执行行动**时，`TurnContext` 的计划、剩余队列和实际执行记录引用同一个事件对象。轮到该行动才由 `PhaseManager` 初始化并运行。回合仍然控制行动时钟、印记清理与提前结束。先手已获胜时，后续阶段无需初始化。
5. **恢复战斗**时，从相同版本的定义和快照中恢复已接受的选择，在双方锁定后重新创建阶段。不会保存阶段对象或执行闭包。重放中的实体引用沿用稳定队伍位置与技能槽映射。

## 注册和开放

受信任的本地宿主把无状态的行动定义放入内容目录，再按玩家开放。注册后默认没有人能用。示例中的 `CapturePhase` 和 `CaptureContext` 定义在 [registered-actions.test.ts](../test/engine/registered-actions.test.ts)。

```ts
const id = 'expedition:capture'
const capture = defineBattleAction({
  id,
  options(player) {
    const enemy = player.battle!.getOpponent(player)
    const slot = enemy.team.indexOf(enemy.activePet)
    return ['normal', 'boosted'].map(mode => mode + '/' + slot)
  },
  canExecute(player, option) {
    return !option.startsWith('boosted/') || player.currentRage >= 5
  },
  prepare(turn, player, choice) {
    return new CapturePhase(new CaptureContext(turn, player, choice, 10))
  },
})

const content = createOfficialContent(data, revision, { actions: [capture] })
const [a, b] = content.parsePlayers(teams, { actions: { [teams[0].id]: [id] } })
```

玩家拿到的一个选项为 `{ type: 'action', player: a.id, action: 'expedition:capture', option: 'boosted/0' }`。引擎只比较玩家、行动 ID 和选项键，键的含义由定义解释。无目标行动可以只提供一个固定键。每个行动的选项键必须非空、唯一，且同一版本下可重复生成。用稳定队伍位置指代目标，避免依赖临时实例 ID。

`options` 在查询、提交和恢复时都可能执行。只读战况，切勿在这里支付、抽随机数或依赖另一个玩家提交的内容。技能和印记可以在 `OnDetermineSelections` 中只禁用 `boosted/0`。普通补位、奖励换宠和联合锁招窗口不会列出扩展行动。

快照只保存开放的行动 ID 和已提交的选择。恢复时由同版本目录重新绑定代码，拒绝缺失定义和不再合法的选项。更改键含义或结算规则时，宿主需要同步更改目录版本。CLI 的输入记录保留座位、行动 ID 和选项键，重放仍须有对应的内容目录。

## 捕捉和战后入队

示例中对手先换宠会使锁定的目标失效。这次投掷占用行动机会，保留怒气，跳过捕捉判定。强化投掷成功扣除 5 点怒气后保证捕捉成功。测试将成功捕捉简化为直接胜利，通过阶段事件取出物种 ID。正式玩法还需要决定多敌人离场、补位、捕获实例数据和战果展示。

战斗结束后，远征在自己的 `PhaseManager` 中执行 `RecruitPhase`。两个异步委托分别选择替换位置和输入名字。选择位置后保存物种和位置就可以恢复到取名，不用重新结算战斗。取消后的迟到回答不会写入队伍。委托、阶段和 Promise 都留在运行时。

实验只用于本地宿主。联机服务继续用原有的 `PlayerSelectionSchema` 校验输入。现有模式没有开放任何扩展行动，客户端也无需认识捕捉和战后取名。

## 远征中的连续操作和重放

在[整备和选招实验](../test/engine/expedition-actions.test.ts)里，队伍、成员和待领取奖励都是普通数据。每局远征创建一个会话，更改首发是常驻操作。实验暂时只在战后整备时开放技能调序，战斗期间锁定全队技能顺序和首发。

```ts
const session = createActionSession([setStarter])

const reward = session.open(rewardSave, {
  actions: [swapSkills, takeReward],
  complete: run => !run.reward,
})
reward.execute(swapSkills('reserve', 0, 1))
reward.execute(setStarter('reserve'))
reward.execute(takeReward('offer-2', 'reserve', 0))
await reward.done

// 进入下一战，选招期间锁定队伍配置。
const planning = session.open(turnSave, { disable: [setStarter] })
planning.offers(setStarter) // false
planning.offers(swapSkills) // false
```

`offers` 判断当前窗口是否开放指定操作。`reward.canExecute(setStarter('reserve'))` 可以在提交前检查具体参数和业务规则，无需枚举精灵、技能和位置的组合。战斗中提交的调序操作和对应的重放记录都会被拒绝，远征存档和战斗实例均保持原有排列。正式出招仍交给 Battle，宿主在提交后关闭远征操作窗口。

会话同时只允许一个活动窗口。打开新窗口后，旧入口立即失效。临时禁用随窗口结束，阶段也不能以同名操作覆盖常驻定义。不同远征可以复用同一批定义。完成条件满足、宿主调用 `close()` 或会话切换窗口都会结束等待，所以宿主通过状态判断是否已领奖。阶段取消时也要关闭窗口。

远征窗口中的操作函数接收当前状态和参数，返回下一份状态。领奖内部直接调用替换技能函数，日志只记领奖。窗口禁止嵌套提交。操作与完成条件必须同步且无副作用，调用方把状态当作只读数据，系统不会复制整局状态来回滚修改。

宿主保存 `{ window, sequence, state }`，为每次交互指定可复现、包含规则版本的唯一窗口标识。恢复时用同一阶段的配置重新开窗，从对应序号开始逐条调用 `replay(record)`。每个窗口的 `records` 只含它接受的记录。实时输入和重放使用相同的权限与参数检查。参数使用可序列化的数据和稳定 ID。

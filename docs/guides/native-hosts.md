# 原生宿主接入

## 构造与内容身份

内容加载示例见[内容结构](content-structure.md)。`NativePackLoader` 接收可信构建身份与内容工厂，传输层通过文件或 HTTP 读取 manifest 和资源。元数据中的 Effect ID 连接编译后的 TS。缺失引用会在发布目录前失败。

原生 revision 包含可信代码构建身份、按序的包身份和元数据。元数据的表示及顺序变化也会改变 revision；资源 URL、locale 展示和图片不改变可执行内容身份。可通过 `revision` 指定环境标识，加载器不再将它作为内容校验和比较。构建身份由可信本地构建提供。

```ts
import { LocalBattleSystem } from '@arcadia-eternity/battle/host'

const { content } = await loader.load('builtin:base')
const [a, b] = content.parsePlayers([teamA, teamB], { aiPlayerIds: ['playerB'] })
const battle = content.createBattle(a, b, { rngSeed: 201 })
const system = new LocalBattleSystem(battle, content)
const unsubscribe = system.BattleEvent(onMessage, { viewerId: a.id })
await system.ready()
const { window, selections } = await system.getDecision(a.id)
const move = selections.find(action => action.type === 'use-skill')
if (move) await system.submitAction(move, window)
```

`LocalBattleSystem` 实现 `IBattleSystem`。Battle 负责规则、视图、计时和动画。`ready()` 在首次输入等待和决策计时就绪后返回，并发调用共享首次准备。异步错误通过 `waitForCompletion()` 和后续宿主调用报告。`cleanup()` 可以重复调用，取消等待并释放资源。

## 提交行动

`getDecision(playerId)` 立即读取当前回合、窗口标识和该玩家的候选项。选队、选招和换宠时，每方在一个窗口内只能确认一次。确认后候选项为空，等待对方时仍可投降。玩家自选首发等操作可以用 `canExecute(selection, window)` 预检，提交时会重新校验。

`submitAction(selection, window)` 只接受当前窗口的输入。结算中、窗口已过期或战斗结束时，提交会被拒绝。按日志连续驱动多轮战斗时，先调用 `waitForPendingDecision()` 等待稳定的输入窗口，再提交该窗口的动作。同一回合可以先换宠再选招，不能仅凭回合号判断窗口。

直接提交 `getAvailableSelection(playerId)` 返回的候选对象时，适配器会沿用原窗口标识。复制或重建选择时，请保留查询得到的 `window` 并随选择一起提交。窗口标识不会随选择对象序列化。详见[战斗行动与决策窗口](../../packages/battle/docs/battle-actions.md)。

每次消息/计时订阅独立可移除。浏览器协议中的状态计数器及 delta 由宿主适配，核心快照保留核心计数语义。投降通过 Battle 的已有结束路径结算，无需对方提交选择。

## 各宿主入口

| 宿主             | 入口与约定                                                                                                                              | 主要检查                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 服务端           | 单进程服务器创建原生 对战                                                                                                               | `pnpm test:server`、`pnpm typecheck:server`、`pnpm lint:server`                           |
| 本地与非 UGC P2P | `packages/web-ui/src/services/nativeBattleFactory.ts` 捕获本次启动的元数据；旧草稿试战使用独立快照，非 UGC P2P 等待异步构造完成后初始化 | `pnpm test:web-native`、`pnpm typecheck:web`、`pnpm lint:web`、`pnpm test:web-native:e2e` |
| CLI 本地         | `bin/native-local-battle.ts` 加载原生内容并通过现有控制台接口运行；输入仍为 YAML/JSON 队伍草稿                                          | `pnpm test:cli-native`、`pnpm build:cli`                                                  |

各入口每场分配新的精灵和技能实例，保留队伍元数据与显式 HP。队伍草稿即使来自同一文件，也不复用战斗实例身份。

## 委托选招

双方都使用 `Player`。`player.controller` 未设置时，宿主负责提交输入。设置后，选招或换宠阶段生成候选动作，启动计时，调用一次策略，再通过 `Battle.setSelection` 提交。重发提示消息不会触发决策。队伍预选仍由宿主为托管席位提交默认阵容。

下面的策略让对手首回合优先强化物攻，其他时候按进攻收益选招。

```ts
import { battlePolicies, type BattlePolicy } from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'

const rival: BattlePolicy = {
  decide(ctx) {
    if (ctx.window === 'turn' && ctx.turn === 1) {
      const boost = ctx.actions.find(action =>
        ctx
          .skill(action)
          ?.operations.some(
            row =>
              row.operation === 'changeStatStage' &&
              row.target === 'self' &&
              row.stat === 'atk' &&
              row.direction === 'up',
          ),
      )
      if (boost) return boost
    }
    return battlePolicies.offensive.decide(ctx)
  },
}

const content = createOfficialContent(data, revision, { policies: { rival } })
const [player, opponent] = content.parsePlayers([teamA, teamB], {
  controllers: { [teamB.id]: 'rival' },
})
```

普通对象或类实例都可以实现 `BattlePolicy`。`decide(ctx)` 必须同步返回一个候选动作，漏选或返回非法动作都会报错。策略可以直接调用其他策略的 `decide(ctx)`，自行决定什么时候转交。

内置进攻策略使用 `highestScore(attackScore)`。`highestScore` 将各个评分函数的结果相加，最高分并列时用当前席位的 `ctx.randomInt` 选一个。`attackScore` 按威力、段数、命中、属性克制与同属性加成估算进攻收益，实际伤害仍由战斗阶段结算。

策略随机源沿用 CLI 的种子约定，A、B 两个席位分别使用 `${seed}/ai/0` 和 `${seed}/ai/1`。策略多抽几次不会改变另一方的随机序列，双方提交相同行动时命中、暴击和伤害浮动也保持一致。宿主注入不提供种子的自定义战斗随机源时，策略使用 `rngSeed`，省略时按 `0` 派生。

每次 `chooseAction` 中的抽样都会推进该席位的序列。更换策略或暂时交回手动控制会保留进度。快照从首次抽样起保存两条序列的状态。旧快照保留原有战斗随机源和已选行动，后续策略从各自序列的起点开始，结果可能与旧版不同。

- `ctx.window` 区分 `turn`、`forced-switch`、`faint-switch`、`switch-skill`。`ctx.turn` 从 1 开始，换宠窗口对应即将执行的回合。
- `ctx.actions` 排除投降。联合换宠选招按预计上场怒气筛选，入场效果仍可能改变实际可用怒气。`ctx.skill(action)` 提供当前技能数值、操作和印记关联，换宠或待机时可能为空。
- `ctx.self`、`ctx.opponent` 和 `ctx.marks` 是冻结的玩家视角数据。宿主开启 `showHidden` 也不会向策略展示对手未公开的技能或待提交指令。启用战斗历史后，`ctx.readHistory` 返回公开事件。历史查询和 `ctx.randomInt` 仅在本次同步决策中可用。
- 原生宿主可直接设置 `player.controller = rival`，或赋值 `undefined` 交回手动控制。变更从下一个输入窗口生效，保留已提交的选择。若只委托当前一次行动，可在等待输入时调用 `battle.setSelection(chooseAction(player, rival))`。

`aiPlayerIds` 继续指定默认策略，`controllers` 按玩家 ID 指定的策略优先。内置 ID 为 `default`、`random`、`offensive`。Worker 通过 `SandboxBattleInput.controllers` 接收内置 ID。自定义策略对象由可信原生宿主注册，不能随队伍数据或 Worker 消息传入。

快照保存策略 ID 和已提交的动作，恢复时从同一修订的目录解析策略。直接使用 `SnapshotCatalog` 时通过 `registerPolicy(id, policy)` 登记策略对象。同一目录的多场战斗可以共用这个对象，快照不会保存对象字段或闭包中的可变状态。跨回合进度应取自战况、印记或已记录的事件。旧版 `AIPlayer` 快照恢复为使用默认策略的 `Player`。

## 队伍预选

宿主构造选项可启用队伍预选。双方名单先完整验证，再修改阵容；选中的精灵与技能保留实例身份。FULL_TEAM、TEAM_SELECTION、VIEW_ONLY 沿用已有协议，双方确认后只启动一次。预选计时保留总预算，进入战斗时重置普通回合限时；超时选择合法默认阵容。投降、总时间耗尽与 cleanup 终止预选。

预选过程通过原生宿主快照保存双方选择/确认状态及原计时期限；恢复不重发预选开始或清空已确认选择。预选结束后的正常等待点恢复所选阵容，不重开预选。浏览器预选输入复制 pet-ID 数组，避免保留 Vue 代理或调用方可变引用。

## 在线重连与恢复边界

当前单进程服务器在内存中持有房间和战斗。页面刷新与短时断线可凭有效会话重连仍存活的进程；停机、崩溃、升级会结束房间。服务端不写 Redis 检查点或在线动作日志，也不从初始快照自动重放恢复，详见[服务端运行时](server-runtime.md)。

核心与本地宿主的快照仍支持[列出的等待点](snapshots.md)，恢复时使用与捕获版本匹配的内容目录、规则及绑定工厂。CLI 使用自己的[离线 replay 合同](cli.md)。持久检查点与跨进程在线恢复继续由 #224／#244 跟踪。

## 验收范围

库的 Node/Chrome HTTP 探针使用 `pnpm verify:battle-native-pack`，覆盖完整动作脚本、新目录恢复、AI、计时/动画与重连期限，并拒绝效果 DSL 请求。浏览器页面与真实私房服务分别验收：私房流程需要实际单进程服务和双客户端；完整网络异常与结束后再开局矩阵继续归 #211。服务器托管的 UGC 由服务器执行；P2P 则由选定的玩家宿主使用房间锁定的已准备材料。两种来源见[内容读取边界](content-loading-boundaries.md)。

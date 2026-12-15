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

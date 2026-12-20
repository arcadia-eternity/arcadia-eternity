# 战斗页接入与生命周期

入口为 `packages/web-ui/src/pages/battlePage.vue`。路由对战、回放与嵌入式单场对战共用一套场景、精灵、状态条和指令。模式自行持有跨场次数据。战斗页只展示已经由宿主打开的一场战斗。

## 接入一个本地模式

1. 从已安装环境获得显示数据和运行材料。调用 `useGameDataStore().useLocalBattleContent` 并保存返回的释放函数。多场使用同一版本时，让外层持有环境。切换版本或退出模式时释放。
2. 打开一个新会话。需要完整结算的模式在 `ready()` 之前订阅宿主事件。用 `useBattleStore().initBattle(system, playerId, 'local', isActive)` 打开玩家视角。保留宿主的观战和玩家视角隔离。
3. 初始化成功后挂载 `BattlePage`。同一路由下以场次身份作为 Vue 的 key。投掷、奖励或存档写入不改变场次身份。宿主打开失败由创建者清理，交接成功后由战斗页清理。预热句柄不能充当已开战会话。
4. 有自定义战后操作时传入 `#result`。KO 动画完成后，插槽接替技能栏，场景仍挂载。省略插槽会使用 `BattleResult.vue` 的战报与路由操作。回放由 `BattleReplayDock.vue` 控制。
5. 战斗界面按玩家视角播放消息，宿主在战斗完成后提供最终状态。两个时机可能不同。不要从动画、剩余血条或台词推断胜负。保留宿主订阅直到结算完成，并在放弃本场时释放。

## 模式指令

`commandTabs` 为每个额外面板提供 id、标题和 `BattleGlyph` 图标。指令栏统一处理按钮样式和面板切换。通过 `#commands="{ tab, actions, submit, close }"` 提供面板。等待对方、播放动画、观战或回放时没有可提交的注册动作。只能把本次 actions 中的原始对象交给 submit，使宿主能校验同一输入窗口。提交后调用 close 返回技能或换宠栏。

宿主创建 Worker 时可通过 `exposeHostWorker` 注册编译时的 `HostCatalogExtension`。环境包和开战参数都不能注册可执行代码。开战参数中的 actions 仅按席位授权已有的动作 ID。自定义 Worker 独立持有池，租约结束后释放。普通本地对战和网络对战继续使用原入口。

## 职责边界

以下文件都在 `packages/web-ui/src/composition/battle/`。

| 模块                  | 负责的状态和资源                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `useBattleViewport`   | 容器尺寸、横屏、缩放和全屏                                                                     |
| `useBattleMedia`      | 解析场景、皮肤、精灵及其备用表现，维护当前队伍媒体预载                                         |
| `useBattleStartup`    | 必需与可降级资源、重试、首次握手、登场。资源就绪后启动动画控制器，加载画面退出后才发出玩家就绪 |
| `useBattleConnection` | 断线计时、重连快照、离开观战与会话清理                                                         |
| `useBattleCommands`   | 队伍选择、技能和换宠的可操作条件、确认窗口与提交                                               |
| `useBattleTimeline`   | 消息分组、串行队列和重新同步。新快照使旧批次失效，卸载前解除订阅                               |
| `useBattleStage`      | 执行当前动画任务，在命中与换宠等时机应用状态差量                                               |
| `useClimaxIntro`      | 大招前奏、震动、取消与超时。每个场景独立持有动画句柄                                           |
| `useBattleFinish`     | 胜负表现、KO 与显示结算层的时机。快照撤回结束状态时取消之前的延迟                              |

同一会话的断线重连走现有快照恢复逻辑。新场次使用新宿主、订阅和队列。共享的 Worker 与已准备内容可继续复用。不能把已结束的宿主重新用作下一场，也不能将旧场次的取消信号用作新场次的信号。

## 验证

先按根目录 AGENTS.md 准备工作区构建产物。运行 `pnpm test:web-native` 和 Web UI 包的 `type-check`。浏览器可在根目录执行以下命令。

```sh
pnpm --filter @arcadia-eternity/web-ui exec playwright test \
  e2e/battle-replay-layout.spec.ts e2e/battle-resource-readiness.spec.ts \
  e2e/mobile-battle.spec.ts e2e/native-local-battle.spec.ts e2e/swf-isolation.spec.ts \
  e2e/expedition-battle.spec.ts
```

资源故障用例使用受控的媒体响应，主要验证降级和恢复。真实资源的视觉验收需要独立运行。

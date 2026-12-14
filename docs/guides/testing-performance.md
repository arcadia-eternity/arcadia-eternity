# 战斗测试的执行与触发范围

`pnpm test:battle` 使用独立进程并行运行测试文件，默认工作进程数为 `min(2, availableParallelism())`。每个文件保持隔离，单个文件内部顺序执行，避免共享的配置仓库、日志和模拟计时器互相影响。可以按机器负载覆盖并发数：

```sh
pnpm test:battle --maxWorkers=4
pnpm test:battle test/engine/port.test.ts
```

公共包入口指向 `dist`，修改运行时代码后仍需先构建相关依赖。不要直接以 `--changed` 推断源文件与测试的关系：运行时导入的是构建产物，测试还会读取 YAML 和 JSON 文件。

## CI 的选择规则

`changes`、`creator-docs` 和 `code-quality` 并行启动。`changes` 选择测试范围，`code-quality` 通过后才启动对应的回归任务。连续推送时，新提交可以在分片启动前取消旧运行。基础检查失败时先修复报错，下一次主分支推送会补跑全量回归。

| 改动                                            | 运行范围                           |
| ----------------------------------------------- | ---------------------------------- |
| 普通文档、其他工作流、监控配置                  | 跳过战斗回归检查                   |
| server                                          | 服务端和浏览器检查                 |
| console、packages/cli、bin                      | 服务端和离线 CLI 检查              |
| 根 rolldown.config.js                           | 离线 CLI 检查                      |
| web-ui、resource                                | 浏览器检查                         |
| client、database、p2p-transport 等两端共用依赖  | 服务端和浏览器检查                 |
| battle、基础包数据、pack-loader、公共运行时依赖 | 全部战斗检查                       |
| content-dev、SDK 打包脚本与 UGC 示例            | 按消费依赖覆盖服务端、浏览器和 CLI |
| 锁文件、共享根配置、运行时构建脚本或本工作流    | 全部战斗检查                       |

`headless-battle` 和 `native-server-entry` 分别使用 `headless` 和 `server` 输出。本地浏览器、联网对战和静态站验收使用 `browser` 输出，并行运行。`offline-cli` 和 `content-tooling` 使用 `cli` 输出，并行验证 CLI 与内容工具。`server-cli-lifecycle` 和离线 CLI 测试都会构建根 CLI，因此 `bin`、`packages/cli` 和 `console` 的改动会触发这两组测试。

普通改动按 workspace 清单递归推导依赖。PR 使用合并基点，重命名同时检查新旧路径。主分支推送还会在最近 20 次本工作流的主分支推送中查找第一父链上已结束的运行，把中途取消或尚未完成的改动纳入本轮。手动触发、强制推送、历史缺失或 GitHub 查询失败时全量运行。`changes` 日志会打印 `profile`、文件清单和各组开关。

- `media` 仅适用于全部改动都在 `packs/base/data/{presentations,resources}/groups/*.yaml` 的情况。保留内容工具、打包复现、浏览器构建、静态资源、联网和管理验收。本地 E2E 选取内容表现、皮肤、队伍、战斗与回放。混入战斗数据或效果代码即恢复常规依赖判断。
- `release` 仅用于前一提交已通过主分支回归的发版推送。脚本逐项比对发布清单、包版本及示例和模板中的 SDK 依赖版本，只接受同一主版本内的正式版本升级和相应的变更日志。保留 CLI 生命周期与升级、离线 CLI、内容工具、浏览器入口、静态站和管理验收。本地 E2E 检查创意工坊和内容安装升级。其他包含发布清单的主分支推送全量运行。

`code-quality` 在干净目录执行 Knip，再运行 `pnpm build:package`。同一次工作流内，各分片从 `workspace-<SHA>` 还原 `packages/*/dist`、`packs/*/dist` 和 `packs/base/skins.json`。tar 保留 SDK 可执行权限，产物保留一天。重跑时若产物已过期，分片在本机重新构建。SQLite 原生驱动、独立 PostgreSQL 实例、生产 CLI 与配套网站构建仍由各自的任务负责。

`native-server-entry` 和 `server-cli-lifecycle` 各用 3 个独立的 PostgreSQL 实例并行运行 Vitest 分片。分片内按文件串行执行，避免数据库和进程生命周期相互干扰。每组的第 2 片承担额外的非分片检查。新增或重命名测试文件后，Vitest 可能重新分配文件，可用以下命令核对分布，再根据 CI 耗时调整额外检查的位置。

```sh
for shard in 1 2 3; do
  (cd packages/server && pnpm exec vitest list --filesOnly --shard="$shard/3")
  pnpm exec vitest list bin/__tests__/server-*.test.ts --filesOnly --shard="$shard/3"
done
```

`code-quality` 在构建前运行 Knip，再生成工作区声明，依次运行 `pnpm lint:workspace`、`pnpm typecheck:non-web` 和 `pnpm typecheck:workspace`。即使战斗回归任务按路径跳过，非 Web 包、根 CLI、脚本和单文件示例仍会接受检查。浏览器任务负责 Web 包的 lint 和类型检查。

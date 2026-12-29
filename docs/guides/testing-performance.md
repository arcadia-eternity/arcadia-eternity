# 战斗测试的执行与触发范围

`pnpm test:battle` 使用独立进程并行运行测试文件，默认工作进程数为 `min(2, availableParallelism())`。每个文件保持隔离，单个文件内部顺序执行，避免共享的配置仓库、日志和模拟计时器互相影响。可以按机器负载覆盖并发数：

```sh
pnpm test:battle --maxWorkers=4
pnpm test:battle test/engine/port.test.ts
```

公共包入口指向 `dist`，修改运行时代码后仍需先构建相关依赖。不要直接以 `--changed` 推断源文件与测试的关系：运行时导入的是构建产物，测试还会读取 YAML 和 JSON 文件。

## CI 的选择规则

普通推送首次运行时，工作流先检查是否已有相同内容的成功运行。`changes` 再按[选路脚本](../../scripts/battle-ci-scope.mjs)确定范围。除已验证的重复推送和 `metadata` 外，`creator-docs` 和 `code-quality` 并行运行，后者通过后才启动对应的回归任务。连续推送时，新提交可以取消旧运行。

| 改动                                           | 运行范围                           |
| ---------------------------------------------- | ---------------------------------- |
| 普通文档、监控配置                             | 跳过战斗回归检查                   |
| server                                         | 服务端和浏览器检查                 |
| console、packages/cli、bin                     | 服务端和离线 CLI 检查              |
| 根 rolldown.config.js                          | 离线 CLI 检查                      |
| web-ui、resource、远征、配套网站构建脚本       | 浏览器检查                         |
| `packs/environment-*/package.json`             | 浏览器、离线 CLI 和内容工具        |
| `scripts/content-structure.mjs` 和对应测试     | 无界面战斗检查                     |
| client、database、p2p-transport 等两端共用依赖 | 服务端和浏览器检查                 |
| battle、基础包数据、pack-loader、schema        | 全部战斗检查                       |
| content-dev、SDK 打包脚本与 UGC 示例           | 按消费依赖覆盖服务端、浏览器和 CLI |
| 锁文件、共享根配置、运行时构建脚本或本工作流   | 全部战斗检查                       |

`headless-battle` 使用 `headless` 输出，包含 schema 和内容结构测试。`native-server-entry` 和 `server-cli-lifecycle` 使用 `server` 输出。本地浏览器、联网对战和静态站验收使用 `browser` 输出，管理验收在 `browser` 或 `server` 命中时运行。`offline-cli` 和 `content-tooling` 使用 `cli` 输出，并行验证 CLI 与内容工具。

普通改动按 workspace 清单递归推导依赖，根目录的网页构建输入另有显式映射，包括 `scripts/expedition-release.ts` 和 `scripts/stage-paired-website.mjs`。PR 使用合并基点，重命名同时检查新旧路径。主分支推送还会在最近 20 次本工作流的主分支推送中查找第一父链上已结束的运行，把中途取消或尚未完成的改动纳入本轮。手动触发、强制推送、历史缺失、GitHub 查询失败或上次失败且 `code-quality` 未通过时全量运行。`changes` 日志会打印 `profile`、文件清单和各组开关。

- `media` 仅适用于全部改动都在 `packs/base/data/{presentations,resources}/groups/*.yaml` 的情况。保留内容工具、打包复现、浏览器构建、静态资源、联网和管理验收。本地 E2E 选取内容表现、皮肤、队伍、战斗与回放。混入战斗数据或效果代码即恢复常规依赖判断。
- `metadata` 适用于仅变更 `AGENTS.md`、`docs/VERSION_MANAGEMENT.md`、`.github/release-please-config.json` 的提交，以及符合现行发行清单规则的 PR 和主分支推送。脚本核对同一主版本内的正式版本升级、依赖选版、锁文件和随附组合等变更。主分支发行还要求直接前一提交已通过。发行清单变更中混入环境规则或其他代码时会触发全量检查。`release` 子集仅保留给旧版合并清单的主分支推送。

`code-quality` 在干净目录执行 Knip，再运行 `pnpm build:package`。同一次工作流内，各分片从 `workspace-<SHA>` 还原 `packages/*/dist`、`packs/*/dist`、`packs/base/skins.json` 和 `packs/base/workshop-cover-thumb.png`。tar 保留 SDK 可执行权限，产物保留一天。重跑时若产物已过期，分片在本机重新构建。SQLite 原生驱动、独立 PostgreSQL 实例、生产 CLI 与配套网站构建仍由各自的任务负责。

## 分片与复核

`native-server-entry` 和 `server-cli-lifecycle` 各用 3 个独立的 PostgreSQL 实例并行运行 Vitest 分片。分片内按文件串行执行，避免数据库和进程生命周期相互干扰。服务端第 1 片另跑 client 测试，第 2 片覆盖数据库和加载器，第 3 片另跑 p2p-transport 测试。

`static-browser-entry` 和 `native-browser-entry` 分别跑 Web Vitest 第 1 片和第 2 片。两片覆盖整个 Web 测试目录，每片使用单个 Worker，减少对限时战斗的干扰。浏览器任务还用 `pnpm verify:expedition:routes` 验证远征排程。常规本地 Playwright 分片包含 `expedition-slots.spec.ts` 的建档、刷新和中断恢复。远征长流程可用 `pnpm test:expedition:e2e` 单独运行。

新增或重命名测试文件后，可用以下命令核对分布。列出文件只能确认收集范围，实际耗时和跳过项需检查运行日志。

```sh
for shard in 1 2 3; do
  (cd packages/server && pnpm exec vitest list --filesOnly --shard="$shard/3")
  pnpm exec vitest list bin/__tests__/server-*.test.ts --filesOnly --shard="$shard/3"
done
for shard in 1 2; do
  pnpm --filter @arcadia-eternity/web-ui exec vitest list --filesOnly --shard="$shard/2"
done
pnpm --filter @arcadia-eternity/web-ui exec playwright test --list e2e/expedition-slots.spec.ts
```

常规运行中，即使战斗回归任务按路径跳过，`code-quality` 仍会检查非 Web 包、根 CLI、脚本和单文件示例。浏览器任务负责 Web 包的 lint 和类型检查。

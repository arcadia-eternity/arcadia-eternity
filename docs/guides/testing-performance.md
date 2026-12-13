# 战斗测试的执行与触发范围

`pnpm test:battle` 使用独立进程并行运行测试文件，默认工作进程数为 `min(2, availableParallelism())`。每个文件保持隔离，单个文件内部顺序执行，避免共享的配置仓库、日志和模拟计时器互相影响。可以按机器负载覆盖并发数：

```sh
pnpm test:battle --maxWorkers=4
pnpm test:battle test/engine/port.test.ts
```

公共包入口指向 `dist`，修改运行时代码后仍需先构建相关依赖。不要直接以 `--changed` 推断源文件与测试的关系：运行时导入的是构建产物，测试还会读取 YAML 和 JSON 文件。

## CI 的选择规则

工作流通过轻量 `changes` job 按改动范围决定运行哪些检查。无关改动会跳过测试，检查名称仍会出现在 PR 上。

| 改动                                            | 运行范围                           |
| ----------------------------------------------- | ---------------------------------- |
| 普通文档、其他工作流、监控配置                  | 跳过战斗回归检查                   |
| server                                          | 服务端检查                         |
| console、packages/cli、bin                      | 服务端和离线 CLI 检查              |
| 根 rolldown.config.js                           | 离线 CLI 检查                      |
| web-ui、resource                                | 浏览器检查                         |
| client、database、p2p-transport 等两端共用依赖  | 服务端和浏览器检查                 |
| battle、基础内容包、pack-loader、公共运行时依赖 | 全部战斗检查                       |
| content-dev、SDK 打包脚本与 UGC 示例            | 按消费依赖覆盖服务端、浏览器和 CLI |
| 锁文件、共享根配置、运行时构建脚本或本工作流    | 全部战斗检查                       |

`headless-battle` 和 `native-server-entry` 分别使用 `headless` 和 `server` 输出。本地浏览器、联网对战和静态站验收使用 `browser` 输出，并行运行。`offline-cli` 和 `content-tooling` 使用 `cli` 输出，并行验证 CLI 与内容工具。`server-cli-lifecycle` 和离线 CLI 测试都会构建根 CLI，因此 `bin`、`packages/cli` 和 `console` 的改动会触发这两组测试。

包的传递依赖从 workspace manifests 递归推导，修改相关包内部任意文件时保守运行该包对应的检查。手动执行、缺失 Git 历史、无法确定改动范围时全部运行。PR 使用合并基点，push 使用前后提交，重命名同时考虑新旧路径。同一 PR 或分支的新提交会取消旧的未完成运行。

`native-server-entry` 和 `server-cli-lifecycle` 各用 3 个独立的 PostgreSQL 实例并行运行 Vitest 分片。分片内按文件串行执行，避免数据库和进程生命周期相互干扰。每组的第 2 片承担额外的非分片检查。新增或重命名测试文件后，Vitest 可能重新分配文件，可用以下命令核对分布，再根据 CI 耗时调整额外检查的位置。

```sh
for shard in 1 2 3; do
  (cd packages/server && pnpm exec vitest list --filesOnly --shard="$shard/3")
  pnpm exec vitest list bin/__tests__/server-*.test.ts --filesOnly --shard="$shard/3"
done
```

`code-quality` 在构建前运行 Knip，再生成工作区声明，依次运行 `pnpm lint:workspace`、`pnpm typecheck:non-web` 和 `pnpm typecheck:workspace`。即使战斗回归任务按路径跳过，非 Web 包、根 CLI、脚本和单文件示例仍会接受检查。浏览器任务负责 Web 包的 lint 和类型检查。

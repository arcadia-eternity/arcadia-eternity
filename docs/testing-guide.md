# 测试指南

测试入口以根目录和各包的 `package.json`、[战斗工作流](../.github/workflows/battle-baseline.yml)为准。先安装依赖并构建 workspace，再按修改范围选择检查；公共包导入使用 `dist`，修改源码后应重新构建相关依赖。

```sh
pnpm install --frozen-lockfile
pnpm build:package
```

## 内核与官方内容

```sh
pnpm typecheck:battle
pnpm lint:battle
pnpm test:battle
pnpm verify:battle-hosts
pnpm verify:battle-waiting-snapshots
pnpm verify:battle-behaviors
pnpm verify:battle-native
pnpm verify:battle-native-pack
```

跨宿主命令会构建并运行实际 Node／Chrome 探针，需要脚本可发现的 Chrome／Chromium。只运行一个测试文件：

```sh
pnpm test:battle test/engine/port.test.ts
```

作者辅助 API 设计用例另有 `pnpm typecheck:effect-authoring-design` 和 `pnpm test:effect-authoring-design`。并行设置与 CI 触发规则见[测试性能说明](guides/testing-performance.md)。

## 服务端、CLI 和内容工具

| 修改范围                             | 检查                                                            |
| ------------------------------------ | --------------------------------------------------------------- |
| 单进程房间、身份、匹配和账号         | `pnpm typecheck:server`、`pnpm lint:server`、`pnpm test:server` |
| CLI 应用和命令                       | `pnpm typecheck:cli`、`pnpm test:cli`、`pnpm test:cli-native`   |
| 原生加载、npm 包和固定环境           | `pnpm --filter @arcadia-eternity/pack-loader test:run`          |
| 作者 CLI、工作区保存、MCP 和场景任务 | `pnpm test:content-dev`                                         |
| 内容结构整理脚本                     | `pnpm test:content-structure`                                   |

账号 PostgreSQL 持久化测试使用 `TEST_DATABASE_URL`，CI 配置见工作流中的 PostgreSQL service。数据库用例未执行时保留其跳过状态；默认无账号服务不需要数据库。CLI 集成会构建真实命令并执行对战／回放，详见 [CLI 合同](guides/cli.md)。

### Linux 容器重启

```sh
docker build -t arcadia-test .
node scripts/verify-docker-image.mjs arcadia-test
```

脚本只用指定的本地镜像。先后启动两个禁用外网的容器，共用新建的临时卷，核对 SQLite 初始化、服务身份、环境目录、配套网页和正常退出。结束后删除测试容器和临时卷。

## 网页与桌面

```sh
pnpm typecheck:web
pnpm lint:web
pnpm test:web-native
pnpm test:web-native:e2e
pnpm --filter @arcadia-eternity/web-ui test:run
pnpm --filter @arcadia-eternity/web-ui test:content-locales
```

Playwright 需先安装 Chromium：

```sh
pnpm --filter @arcadia-eternity/web-ui exec playwright install chromium
```

远征的 WebKit 检查使用配套网页构建和临时回环服务。脚本模拟 iPhone 触摸和系统固定音量，验证横竖屏组队、静音设置持久化，以及停服断网后重载并从战前恢复。iPhone 外放、锁屏恢复和安全区布局仍需真机验收。

```sh
pnpm exec playwright install webkit
pnpm build:web-distribution
node scripts/verify-expedition-webkit.mjs
```

生产静态离线检查使用实际构建：

```sh
pnpm --filter @arcadia-eternity/web-ui build:static
pnpm --filter @arcadia-eternity/web-ui test:e2e:static
```

在线服务端房间和普通匹配分别使用网页包的 `test:e2e:online:server`、`test:e2e:online:matchmaking`。保留的非 UGC P2P 使用 `test:e2e:online:relay`／`test:e2e:online:webrtc`，已有服务可用对应的 `:external` 入口。UGC 房间由服务端执行，见[客户端与服务器](guides/client-server-boundaries.md)。

使用 Node.js 24 运行 CI 使用的 Electron Node 测试入口。

```sh
pnpm test:prepare
pnpm test:desktop
```

官方内容包升级的集成测试在 Battle Baseline 的服务端任务中单独串行运行。

真实桌面进程、窗口与本地试战另有环境开关和服务前提，见[内容管理验证](guides/content-management.md#验证)与[试战生命周期](guides/local-trial-lifecycle.md#验证范围)。默认跳过的真实宿主测试不计作已验收；正式安装、签名、升级和平台矩阵由 #209／#221 继续跟踪。

## 全仓检查与维护

`pnpm build` 先构建非 Web 工作区包，再运行 lint、类型检查和 CLI 打包。`pnpm test` 先通过 `test:prepare` 构建工作区包及根 CLI，再执行 `test:types` 和各包的 `test:run`。单独运行 `test:run` 前需要准备依赖和产物。

`pnpm typecheck` 依次运行 `typecheck:non-web`、`typecheck:web` 和 `typecheck:workspace`。前两项覆盖 `packages/*` 和 `packs/*` 中的包，最后一项用根 `tsconfig.json` 检查 CLI、TypeScript 脚本和单文件示例。

在仓库根目录用 `pnpm tsgo --version` 查看原生编译器版本。`scripts/tsgo.mjs` 按 `@typescript/native` 的清单加载 TypeScript 7 的 `tsc`，保留调用包的工作目录。ESLint 也使用这个原生包。Vue 和内容 SDK 依赖传统 TypeScript API，工作区的 `typescript` 指向 `typescript-native-bridge`。升级兼容层时同步更新 `pnpm-workspace.yaml` 的 `catalog` 和 `overrides`。

新增工作区包时，按产物和运行环境选用配置。

- `tsconfig.base.json` 统一严格模式、未使用变量检查和模块解析。`tsconfig.lib.json` 增加库声明、声明映射及包内 `dist` 输出。
- 只需检查发布源码的库可直接继承 `tsconfig.lib.json`。有独立测试目录的库用 `tsconfig.build.json` 选择发布源码，包内 `tsconfig.json` 继承它并加入测试，设置 `noEmit`。生成声明和监听声明的命令都指定 `-p tsconfig.build.json`。
- `scripts/lib/rolldown.mjs` 提供单入口库的构建配置。多入口包在各自的 `rolldown.config.js` 中覆盖入口或插件。内容 SDK 用自己的构建脚本，作者模板可在仓库外独立编译。
- Web 包的 `tsconfig.app.json`、`tsconfig.node.json`、`tsconfig.test.json` 和 `tsconfig.electron.json` 分别检查 Vue 应用、工具配置、应用单元测试和 Electron 主进程。浏览器端到端测试和桌面集成测试另行运行。

## 静态质量检查

- `pnpm lint` 依次执行 `lint:workspace`、`lint:web` 和 `lint:unused`。根配置检查非 Web 包、测试、构建配置和维护脚本，TypeScript 规则使用文件所属的项目。Web 包使用独立的 Vue 配置。
- `pnpm lint:battle`、`pnpm lint:server` 和 `pnpm lint:p2p` 可单独检查对应目录，规则与 `lint:workspace` 一致。提交时 ESLint 按文件位置选择配置。
- `pnpm knip` / `pnpm lint:unused`：检查未使用文件、导出、类型、依赖，以及未声明依赖和无法解析的导入。
- `pnpm --filter @arcadia-eternity/web-ui lint:fix`：显式执行网页代码自动修复；常规 lint 不写文件。

Knip 配置在 `knip.jsonc`。新增 CLI 子进程入口、Electron preload、独立内容模板时应登记实际入口，不要将整个源码目录标为入口。发布包的公共入口导出默认保留；枚举成员和命名常量的重复值不作为删除依据。动态构建用途的例外有具体说明：Ruffle 静态复制、Electron rebuild、桌面内置 npm，以及从其他工作区解析的打包工具。不要用全局忽略或成功退出码掩盖新的告警。

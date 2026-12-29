# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project Overview

Arcadia Eternity is a battle simulation and content-authoring platform for the "Joseph Legend" (Seer 2) game. It supports native battles, multiplayer servers, team editing, and community content packages across web and Electron clients.

## Architecture

The pnpm workspace includes `packages/*` and `packs/*`:

| Location                                  | Responsibility                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/battle/src/engine/`             | Native TypeScript battle engine, effects, phases, snapshots, and execution contracts             |
| `packages/battle/src/host/`               | Battle host integration                                                                          |
| `packs/base/`                             | Official content package: manifest, YAML data, TypeScript effects, resources, and locales        |
| `packages/pack-loader/`                   | Shared content loading and installed-package assembly                                            |
| `packages/content-dev/`                   | Authoring tools, project management, content workspaces, environment preparation, CLI, and MCP   |
| `packages/server/src/runtime/`            | Single-process Express and Socket.IO server, rooms, sessions, environments, and account services |
| `packages/server/src/runtime/management/` | Scoped management access, operations, environment bindings, and server settings                  |
| `packages/database/`                      | Shared Kysely persistence using SQLite (`better-sqlite3`) or PostgreSQL (`pg`)                   |
| `packages/web-ui/src/`                    | Vue 3, Pinia, Element Plus, and Vite frontend, including shared management views                 |
| `packages/web-ui/electron/`               | Trusted desktop bridge, local workspace ownership, and local server lifecycle                    |
| `packages/cli/`                           | Offline battle, replay, content, and project commands                                            |
| `bin/`                                    | CLI entry point and server, storage, administration, and backup commands                         |

`packages/protocol`, `interface`, `schema`, `const`, `client`, `console`, and `p2p-transport` provide supporting contracts, clients, and transports. The battle engine uses native TypeScript authoring; the old rules package, Effect Builder DSL, and Rule Graph are removed. The server runtime does not depend on Redis cluster coordination.

## Development Commands

Run commands from the repository root. Root scripts are defined in `package.json`; frontend scripts are in `packages/web-ui/package.json`.

```bash
# Install the workspace dependencies
pnpm install --frozen-lockfile

# Build non-web packages, lint, check types, and build the CLI
pnpm build

# Build the server and its workspace dependencies
pnpm build:server

# Build the bundled CLI
pnpm build:cli

# Build the paired website distribution
pnpm build:web-distribution

# Watch non-web packages and the CLI
pnpm watch

# Start the server backend
pnpm cli server --port 8102 --data-dir .arcadia-server

# Start the frontend development server
pnpm web:dev

# Start the Electron development client
pnpm --filter @arcadia-eternity/web-ui dev:desktop

# Discover current CLI and server options
pnpm cli --help
pnpm cli server --help
```

`pnpm build` does not build the web application. Use `pnpm build:prod` for the production server/CLI and paired website build. Package builds use Rolldown or package-specific builders; the frontend uses Vite.

## Testing

```bash
# Build fresh test artifacts, check types, then run package test:run scripts
pnpm test

# ESLint scopes and unused code/dependencies
pnpm lint
pnpm knip

# All workspace package types plus root CLI and script type checking
pnpm test:types

# battle tests and their dedicated type checking
pnpm test:battle
pnpm typecheck:battle

# Server, account, and management tests
pnpm test:server
pnpm typecheck:server

# Shared SQLite/PostgreSQL storage contract tests
pnpm --filter @arcadia-eternity/database test:run

# Content workspace and authoring tests
pnpm test:content-dev

# Build and test the offline CLI
pnpm test:cli

# Frontend tests and type checking
pnpm --filter @arcadia-eternity/web-ui test:run
pnpm --filter @arcadia-eternity/web-ui type-check

# Browser battle/account scenarios
pnpm test:web-native:e2e
```

Battle, server, storage, CLI, and frontend suites use Vitest; content-development tests use Node's test runner. Browser scenarios use Playwright. Server tests live in `packages/server/test/`, tests in `packages/battle/test/engine/`, and built server CLI lifecycle tests in `bin/__tests__/server-*.test.ts`.

The PostgreSQL storage cases require `TEST_DATABASE_URL` pointing to a disposable test database; cases are skipped when it is absent. SQLite coverage alone does not establish PostgreSQL compatibility. `.github/workflows/battle-baseline.yml` provides the PostgreSQL service and runs both storage and management coverage. Desktop native-driver and packaging validation has a separate workflow; configured jobs are not evidence of successful installed-app validation.

## Persistence and Management Boundaries

- Content packages, environment documents, lockfiles, and immutable prepared artifacts belong to the content workspace. The database stores server settings, environment bindings, accounts, permissions, operations, and audit records; it does not duplicate the authoritative environment documents.
- Each workspace has one write owner. When a desktop client starts its own server, the server shares the client's workspace and prepared content through the private host bridge. It must not create an independent writable copy of the same environment.
- Local and remote management reuse the same resource model and views. Local desktop access uses the trusted bridge; remote and web access use authenticated server APIs with resource-scoped permissions. A player login does not grant administration, and a remote window must not acquire local desktop privileges.
- SQLite and PostgreSQL implement the same storage contracts and account rules. Keep dialect-specific behavior in `packages/database`; Supabase can host an ordinary PostgreSQL database but is not an SDK, Auth, or Data API dependency.
- Persist the server data directory and stable server identity across restarts. Database migrations are explicit; `server db status` is read-only and `server db migrate` initializes or upgrades storage. Existing runtime rooms, seats, and battle sessions remain ephemeral.
- Account providers verify identity; the shared SQL account directory owns durable account identity and bindings. Do not implicitly merge accounts by matching email addresses.
- Acquiring content, preparing an environment, publishing a server binding, and executing third-party code are separate actions. Official services do not execute third-party-maintained code. Community execution requires explicit host policy, and content preparation must not run package lifecycle scripts or evaluate author modules.

## Deployment and Detailed References

Use `Dockerfile` and `docker-compose.yml` for local builds and [ops/production](ops/production/README.md) for the production server. Use `.env.example` for current configuration, including the storage driver, persistent data directory, content sources, account providers, and trusted reverse proxies.

- [Server runtime](docs/guides/server-runtime.md): server runtime and account modes.
- [Unified management](docs/guides/unified-management.md): ownership, permissions, environment bindings, CLI operations, and backup/restore semantics.
- [Account providers](docs/guides/account-provider-design.md): durable identity and provider contracts.
- [Content presentation](docs/guides/content-presentation.md): resources, localization, and rich descriptions.

## Development Patterns

When changing or reviewing online messages, session or room behavior, environment catalogs, resource delivery, renderers, or P2P materials, use the [protocol compatibility skill](.agents/skills/protocol-compatibility/SKILL.md) to decide whether `PROTOCOL_VERSION` must change in the same PR.

- Use the `workspace:` protocol for internal dependencies, following the existing package conventions.
- Use ES modules (`"type": "module"`) and strict TypeScript.
- Reuse an existing skill ID when its name, battle parameters, and effects match. A different learner, animation, or sound alone does not require another skill definition.
- Name base-pack effect IDs for their implemented battle behavior, following existing IDs such as `effect_skill_reduce_opponent_def_1_stage_20_percent`. Never compose an effect ID from skill and species names. Check native fields and search all effect groups before adding a definition. Reuse the same ID wherever the behavior matches.
- Resolve ordinary hit-triggered stat-stage boosts and drops at `EffectTrigger.BeforeHit`, after confirming the hit and before resolving its damage. Use another phase only for an explicitly different trigger such as a miss or defeat.
- Preserve the battle engine's discrete phase processing, deterministic inputs, and snapshot/restore semantics.
- Keep installed packages immutable; authoring changes belong to editable projects and prepared environment revisions.
- Keep transport and database details behind the shared resource/service contracts so desktop, server, and remote flows preserve the same behavior.

## UI Microcopy

Do not add explanatory microcopy, helper text, subtitles, descriptions, or instructional paragraphs to UI components unless they communicate non-obvious, actionable information.

Prefer self-explanatory controls and concise labels. Never narrate what a section or component does. Do not restate headings in descriptions. Preserve necessary warnings, validation feedback, and accessibility information.

When in doubt, omit the text.

## 工作区验证：依赖与构建产物

本仓库通过工作区包的 `dist` 产物及类型声明解析部分跨包导入。拉取代码、切换分支或更新依赖后，旧的声明文件可能导致 `TS2305`（缺少导出）、`TS2307`（找不到模块）及连带类型错误，即使源码已有正确导出。

遇到此类错误，先同步依赖并刷新相关包的构建产物，再判断是否需要修改源码。服务器与根目录 CLI 的验证顺序：

```sh
pnpm install --frozen-lockfile
pnpm build:server
pnpm typecheck:workspace
pnpm typecheck:server
```

其他包的类型检查同样需要先构建其工作区依赖。全仓检查使用 `pnpm build:package` 后运行 `pnpm typecheck`；该汇总命令递归执行 `packages/*`、`packs/*` 的 `typecheck`，再检查根 CLI。内容开发工具为 TypeScript 包，类型检查覆盖其实现与生成的 `.d.ts` 声明，运行逻辑由 Node 测试覆盖。`pnpm test` 会先执行 `test:prepare` 构建工作区包和根 CLI，避免离线集成测试使用旧 `dist`；单独执行 `test:run` 时需要先准备产物。以刷新产物后的检查结果为准，不要为过时的本地产物修改源码或放宽类型约束。

提交前若类型检查失败，应先按上述顺序排查；不要直接认定为既有错误并跳过提交钩子。

## 更新与发版

- 所有依赖版本和锁文件默认由维护者手动管理。除非用户要求更新或本次改动确有需要，保留现有版本和锁定结果。发现可用的新版本时，不顺带升级。
- 按包做最小范围更新，只调整目标依赖、确需联动的依赖及对应锁文件条目。核对差异，说明必要的连带更新，避免全量刷新锁文件。发版时按下述规则同步同批组件。
- `pnpm release` 预览客户端与官方内容发行 PR，核对后用 `pnpm release --merge`。SDK、Battle 及配套库单独用 `pnpm release:sdk` 预览、`pnpm release:sdk --merge` 发行。报告已触发的任务和失败项，除非要求验收或等待，不轮询打包和部署。保留手动停用的 Toy 设置。
- SDK 发版后默认跟进到 npm 发布成功，按当次发行清单确认各包均可用。每次重新列出组织内有独立测试 CI 的社区包，把已有的 SDK 组直接依赖精确锁到本次正式版。只提交依赖清单和对应锁文件，用 `chore(deps):` 推送并跟进各仓库测试结果。
- 社区包正式效果通过 `@arcadia-eternity/content-sdk` 使用引擎能力。测试直接导入的 `battle`、`const` 等包按需显式列入 `devDependencies`，不要依赖基础包的传递依赖或本地主仓。
- 同步依赖时按 `integrity` 核对 `debug/environments/*.package-lock.json` 所需的归档是否都能由根目录的 `npm ci` 缓存。仅在离线安装缺少归档时，按基础包允许的版本范围同步相关锁项，保留基础包固定的旧依赖。
- 跟进 SDK 时保留社区包自身的版本号、基础包选版和兼容声明。只有社区包实际使用了新引擎或 SDK 能力，才因该变化提升社区包版本，并按实际需要调整最低兼容要求。依赖更新不触发社区包发布，也不合并客户端与官方内容发行 PR。
- 基础包、三个环境、stable 和随附组合由同一 PR 更新，无需等 npm 或另开选版 PR。只改环境的 `dependencies`，远征单独选版。不要提交归档。文档和维护改动单独用 `docs:` 或 `chore:` 提交。
- `pnpm release:check` 本地校验，`--online` 检查 npm。重试和回退见[版本与发行工作流](docs/VERSION_MANAGEMENT.md)。

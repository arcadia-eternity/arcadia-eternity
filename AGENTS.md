# Arcadia Eternity

这是一个 pnpm 工作区，使用严格 TypeScript 和 ES 模块，内部依赖用 `workspace:`。目录和开发入口见 [README](README.md) 与[文档导航](docs/README.md)。

## 验证

- 从仓库根目录按[测试指南](docs/testing-guide.md)选择受影响的检查。`pnpm test` 会先构建工作区包和 CLI，再检查类型并运行测试。单跑 `test:run` 前需更新依赖产物。
- 跨包导入依赖 `dist` 和声明文件。拉取代码、切换分支或更新依赖后遇到 `TS2305`、`TS2307`，先运行 `pnpm install --frozen-lockfile` 并重建相关依赖。以刷新后的结果为准，勿为旧产物放宽类型约束或跳过提交钩子。
- 服务器与根 CLI 依次运行 `pnpm build:server`、`pnpm typecheck:workspace`、`pnpm typecheck:server`。全仓类型检查先运行 `pnpm build:package`，再运行 `pnpm typecheck`。
- `pnpm build` 不含网站，生产配套构建用 `pnpm build:prod`。PostgreSQL 测试需要指向可丢弃测试库的 `TEST_DATABASE_URL`。区分 SQLite 和 PostgreSQL 的实测结果，桌面安装包验收也需实际运行。

## 战斗与官方内容

- `packages/battle` 保持离散阶段、输入确定性和快照恢复语义。普通命中触发的能力等级变化在 `EffectTrigger.BeforeHit` 处理，时机为确认命中后、结算伤害前。未命中、击败等明确触发条件使用对应阶段。
- `packs/base` 中名称、战斗参数和效果相同的技能复用同一 ID，即使学习该技能的精灵不同。动画和音效差异由[表现层](docs/guides/content-presentation.md)处理。
- 新增效果前检查原生字段并检索所有效果分组。行为相同就复用 ID，新 ID 按战斗行为命名，如 `effect_skill_reduce_opponent_def_1_stage_20_percent`。禁止拼接技能名和精灵名作为效果 ID。

## 客户端与服务端

- 修改或评审联机消息、会话、房间、环境目录、资源交付、渲染器或 P2P 材料时，用[协议兼容性技能](.agents/skills/protocol-compatibility/SKILL.md)判断是否要在同一 PR 更新 `PROTOCOL_VERSION`。
- [统一管理](docs/guides/unified-management.md)共用资源和服务契约。桌面本地管理走可信桥，远程窗口和网页走按资源授权的 API。玩家登录不授予管理权，远程窗口不得获得本机权限。
- 工作区只有一个写入者。桌面自启服务器通过私有宿主桥共享工作区和准备产物。内容包、环境文档、锁文件和准备产物归工作区，已安装包和准备产物不可变，创作修改写入可编辑项目。
- 获取内容、准备环境、发布绑定、执行第三方代码各自独立。准备时禁止运行包生命周期脚本或求值作者模块。官方服务不执行第三方维护的代码，社区宿主须显式授权执行。
- [服务端](docs/guides/server-runtime.md)重启后保留数据目录和服务器身份。房间、席位和战斗会话只在进程内存活。`server db status` 只读，初始化和升级显式运行 `server db migrate`。
- `packages/database` 封装 SQLite 和 PostgreSQL 方言，对外提供一致的存储契约。Supabase 仅作 PostgreSQL 托管。数据库保存设置、绑定、账号、权限、操作和审计记录，环境文档以工作区为准。
- [身份提供方](docs/guides/account-provider-design.md)验证身份，共享 SQL 账号目录维护账号和绑定，禁止按相同邮箱自动合并。
- [界面文案](.agents/skills/stop-describing-ui/SKILL.md)优先用简短、清楚的控件标签。省略重复标题和操作说明，只补充用户难以推断且可据此行动的信息。保留必要警告、校验反馈和无障碍信息。

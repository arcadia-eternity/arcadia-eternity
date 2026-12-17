# 文档导航

[创作者文档站](https://battle-docs.yuuinih.com) · [第一次创作](https://battle-docs.yuuinih.com/start/first-battle) · [单精灵杯](https://battle-docs.yuuinih.com/make/singles-cup) · [API 参考](https://battle-docs.yuuinih.com/api/)

从 [战斗指南](guides/battle-engine.md) 开始。重构进度与未完成验收统一记录在 [4.0 总览 #200](https://github.com/arcadia-eternity/arcadia-eternity/issues/200)。

| 工作                                  | 文档                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 选择测试与跨宿主检查                  | [测试指南](testing-guide.md)                                                                                                                 |
| 阿卡迪亚远征                          | [双端架构与首段玩法](design/expedition-product.md)                                                                                           |
| 官方内容文件、系列归属与批量整理      | [内容结构](guides/content-structure.md)                                                                                                      |
| 创建 npm 内容包、桌面工作台与外部助手 | [作者入门](guides/ugc-authoring-start.md)、[工具链职责](guides/ugc-toolchain-design.md)                                                      |
| TypeScript 效果、参数与持续取值       | [Effect SDK](guides/effect-sdk.md)、[效果编写](guides/effect-authoring.md)                                                                   |
| 行为定义与独立使用                    | [行为使用](guides/behavior-uses.md)                                                                                                          |
| 包安装、版本选择与源码编辑边界        | [内容管理](guides/content-management.md)、[管理界面](guides/content-manager-design.md)                                                       |
| 各运行场景的内容包读取与准备          | [内容包读取边界](guides/content-loading-boundaries.md)                                                                                       |
| npm 依赖、准入、环境与项目导出        | [npm 内容包](guides/npm-content.md)                                                                                                          |
| 环境、数值与仓库组队设计              | [需求与完整设计](proposals/environment-system-design.md) · [规则与数值契约](proposals/environment-rule-composition.md)                       |
| 跨系统改造的实施顺序与验收            | [整体复核与实施计划](proposals/environment-implementation-plan.md)                                                                           |
| 环境驱动的队伍编辑器                  | [页面组织与配置流程](proposals/environment-team-editor.md)                                                                                   |
| 仓库与组队的环境适配                  | [实例、队伍引用与迁移](proposals/environment-storage-adaptation.md)                                                                          |
| 资源、表现、语言与描述配色            | [内容表现](guides/content-presentation.md)                                                                                                   |
| 本机候选与草稿试战                    | [候选预览](guides/development-preview.md)、[试战生命周期](guides/local-trial-lifecycle.md)                                                   |
| 作品文件与命名空间                    | [作品数据](guides/ugc-works.md)                                                                                                              |
| Node、浏览器、CLI 与服务端接入        | [宿主接入](guides/native-hosts.md)、[CLI](guides/cli.md)                                                                                     |
| 快照、内容身份与行为兼容              | [快照](guides/snapshots.md)、[兼容约定](guides/compatibility.md)                                                                             |
| 服务端运行、普通匹配与身份            | [单进程服务端](guides/server-runtime.md)、[账号提供商](guides/account-provider-design.md)                                                    |
| 配套网页、桌面选服与公开内容同步      | [客户端边界](guides/client-server-boundaries.md)、[部署](guides/paired-web-deployment.md)                                                    |
| 静态离线网页与桌面本机宿主            | [静态网页](guides/static-web.md)、[桌面宿主](guides/desktop-ugc-host.md)                                                                     |
| SWF 桌面播放器                        | [隔离与合成](guides/swf-desktop-isolation.md)                                                                                                |
| 战斗数值显示与动画维护                | [修改器显示](MODIFIER_UI_USAGE_EXAMPLE.md)、[属性评估](ATTRIBUTE_EVALUATION_STRATEGIES.md)、[动画生命周期](animation-state-machine-audit.md) |
| 版本和发行工作流                      | [版本管理](VERSION_MANAGEMENT.md)                                                                                                            |

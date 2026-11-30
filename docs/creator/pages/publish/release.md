同伴需要协作开发时，分享 Git 源项目。玩家需要安装时，分享一个已经验证的版本归档。两种交付可以来自同一个仓库。

## 提交可重建的源码

在「查看并保存」里把草稿写回磁盘，进入「Git 版本管理」核对修改。玩法数据、效果源码、语言、资产、场景测试和锁文件一起提交。日常协作可以直接同步分支。决定发行时，在项目设置确定 npm 包名、版本及兼容范围；已有人使用的内容应保留项目 ID 与命名空间。改了依赖后更新并提交 `package-lock.json`。

## 检查准备发布的文件

在工作台运行「检查并生成发行包」，或在项目目录运行 `arcadia-content workspace . release --execute`。确保许可证声明和 `LICENSE` 已随项目保存。发行检查会构建归档，在独立的消费者目录安装、准备并运行场景测试。核对版本、文件列表和 SHA-512，特别是自己新增的本地素材。

## 发布并验收

1. 提交版本变更并推送源码分支。
2. 在「发布新版本」启动发行工作流，或在 GitHub 的 **Release content pack** 工作流中选择源码分支运行。工作流需要先存在于默认分支。手动运行时将源码提交和归档 SHA-512 分别填入 `source_commit` 和 `expected_integrity`，与桌面启动时提供的校验信息一致。
3. 工作流把归档内容提交到 `release` 分支并打 `v<版本>` 标签。其他项目用 `git+https://github.com/<作者>/<仓库>.git#semver:^<版本>` 依赖它。在另一份本机库中安装，用目标环境建队，验证新内容能进入对战。
4. `publish_github_release` 和 `publish_npm` 默认关闭。需要 `.tgz` 下载时勾选「附加到 GitHub Release」，或配置 Trusted Publishing 后勾选「同时发布到 npm」。它们分发同一份已检查归档。完整输入和验收可从 `author_reference` 的 `release` 主题读取。

## 发布环境

独立环境项目同样通过「发布新版本」发行，模板自带同名工作流 **Release environment**。发行环境须声明 `license`、`engines.arcadia` 并附带 `LICENSE`，所有依赖都要使用 npm 版本范围、Git 发行写法或 HTTPS 归档地址；`file:candidates/*.tgz` 只用于本机调试，发行前请先发布这些资料包并改用它们的版本号。发行检查会在干净目录从 npm 安装依赖并准备环境，归档包含清单、测试队伍、许可证及可选的工坊封面。

## 添加工坊封面

在「项目设置 → 工坊封面」选择图片，或在内容包或环境的项目根目录保存全小写的 `workshop-cover.png`。提交后随新版本发行。图片须为静态 PNG，最大 1 MiB，宽高各不超过 4096 像素。已有的工坊项目会从新版本读取封面，无需重新申请收录。MCP 可通过 `author_reference` 的 `workshop` 主题读取指南，封面文件通过桌面或本机文件工具放置。

打包时会保留原图，另生成 `workshop-cover-thumb.png`，宽高各不超过 480 像素，最大 64 KiB。源码项目只需保存原图。

网站与已安装 SDK 可能处于不同版本。检查归档中是否有原图和缩略图。旧模板需要升级并锁定支持封面的创作 SDK，旧内容包也要合并新版 `.github/scripts/release-payload.mjs`。已有项目的增量更新步骤见 `tool-workflows` 主题。

## 收录到创意工坊

内容包或环境的首个版本公开发行后，在桌面工作台打开「发布新版本」中的「申请官方收录」。填写稳定的工坊项目 ID（如 `creator.my-pack`），选择 Git 或 npm，点击「检查并打开申请表」。如果声明未自动填入，点击「复制声明 JSON」，粘贴到表单的 Declaration 字段。

在 GitHub 上可编辑根据项目名称预填的 Issue 标题，也可以填写可选的「给审核者的备注」，然后自行提交 Issue。标题和备注会显示在公开 Issue 中，仅用于审核沟通。工坊展示的项目简介来自声明的 `summary` 字段。

也可以在源项目运行 `arcadia-content workshop submit . --id creator.my-pack`，使用 npm 来源时加 `--npm`。新版 SDK 的 `file` 建议官方迁移完成后的分组路径。工坊仓库的[迁移 PR #8](https://github.com/arcadia-eternity/arcadia-workshop/pull/8) 合并前，手动 PR 使用 `projects/<id>.json`。合并后，资料包使用 `projects/packages/<id>.json`，独立环境使用 `projects/environments/<id>.json`。Issue 表单始终提交同一份 `declaration`，由审核流程决定放置路径。维护者审核并合并声明后，后续版本会直接出现在工坊。更改收录信息、来源或撤销版本时请联系索引维护者。工坊收录用于发现，第三方效果仍由宿主执行策略决定是否准入。

助手可用 `git_status` 和 `git_diff` 帮你查看磁盘变更，用 `release_check` 和 `job_get` 跟踪发行检查。提交、推送、发布的目标由作者选择，外部助手使用自己的 Git/GitHub 授权。

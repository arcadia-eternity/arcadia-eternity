同伴需要协作开发时，分享 Git 源项目。玩家需要安装时，分享一个已经验证的版本归档。两种交付可以来自同一个仓库。

## 提交可重建的源码

在「查看并保存」里把草稿写回磁盘，进入「Git 版本管理」核对修改。玩法数据、效果源码、语言、资产、场景测试和锁文件一起提交。日常协作可以直接同步分支。决定发行时，在项目设置确定 npm 包名、版本及兼容范围；已有人使用的内容应保留项目 ID 与命名空间。改了依赖后更新并提交 `package-lock.json`。

## 检查准备发布的文件

在工作台运行「检查并生成发行包」，或在项目目录运行 `arcadia-content workspace . release --execute`。确保许可证声明和 `LICENSE` 已随项目保存。发行检查会构建归档，在独立的消费者目录安装、准备并运行场景测试。核对版本、文件列表和 SHA-512，特别是自己新增的本地素材。

## 发布并验收

1. 提交版本变更并推送源码分支。
2. 在「发布新版本」启动发行工作流，或在 GitHub 的 **Release content pack** 工作流中选择源码分支运行。工作流需要先存在于默认分支。通过桌面启动时还会核对源码提交和发行文件与本机已验证归档一致。
3. 工作流把归档内容提交到 `release` 分支并打 `v<版本>` 标签。其他项目用 `git+https://github.com/<作者>/<仓库>.git#semver:^<版本>` 依赖它。在另一份本机库中安装，用目标环境建队，验证新内容能进入对战。
4. 需要时勾选「附加到 GitHub Release」提供 .tgz 下载，或配置 Trusted Publishing 后勾选「同时发布到 npm」。它们分发同一份已检查归档。

## 发布环境

独立环境项目同样通过「发布新版本」发行，模板自带同名工作流 **Release environment**。发行环境须声明 `license`、`engines.arcadia` 并附带 `LICENSE`，所有依赖都要使用 npm 版本范围、Git 发行写法或 HTTPS 归档地址；`file:candidates/*.tgz` 只用于本机调试，发行前请先发布这些资料包并改用它们的版本号。发行检查会在干净目录从 npm 安装依赖并准备环境，归档只含清单、测试队伍和许可证。

## 收录到创意工坊

首个版本发行后，运行 `arcadia-content workshop declare . --id <你的名字>.<项目>` 生成声明（以 npm 分发时加 `--npm`），并向 [arcadia-workshop](https://github.com/arcadia-eternity/arcadia-workshop) 提交只添加 `projects/<id>.json` 的 Pull Request。Registry CI 会复查来源与最近的版本。合并后，之后发行的版本会直接出现在工坊。

助手可用 `git_status` 和 `git_diff` 帮你查看磁盘变更，用 `release_check` 和 `job_get` 跟踪发行检查。提交、推送、发布的目标由作者选择，外部助手使用自己的 Git/GitHub 授权。

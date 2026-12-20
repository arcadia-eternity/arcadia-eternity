# 版本与发行工作流

本页记录仓库中的工作流配置。`main` 是集成和发行分支。代码合入、CI 通过和正式发行分别记录。生产部署、SDK/npm 公开发行、签名安装版与升级验收继续由 #217／#219／#221／#242 跟踪。

| 工作流                                                                      | 配置职责                                                                       |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [战斗检查](../.github/workflows/battle-baseline.yml)                        | 对 `main` 的 PR 和 push 按路径选择内核、服务端、网页、CLI 检查                 |
| [Arcadia 版本兼容性](../.github/workflows/arcadia-engine-compatibility.yml) | 对发往 `main` 的 PR 检查合并后的客户端版本是否满足官方基础包和 Slow 示例的范围 |
| [Release Please](../.github/workflows/release-please.yml)                   | 基于 `main` 管理版本与发行，创建正式发行后触发 npm 发布及生产分支部署          |
| [生产镜像](../.github/workflows/build-production-image.yml)                 | 构建和推送生产 Docker 镜像                                                     |
| [客户端打包](../.github/workflows/package-desktop.yml)                      | 手动选择分支或标签，在 Actions 运行页下载四个原生目标的安装包                  |
| [桌面发行](../.github/workflows/release.yaml)                               | 调用客户端打包工作流，将验证过的安装包与差分更新清单上传到 GitHub Release      |
| [包发布](../.github/workflows/publish-packages.yaml)                        | 由 Release Please 调用，按标签向 npm 发布创作 SDK 或三个官方内容包             |
| [开发镜像](../.github/workflows/build-docker.yaml)                          | 在 Actions 中手动运行 Build and Push Docker Image 构建开发镜像                 |
| [开发通知](../.github/workflows/deploy-development.yml)                     | 镜像就绪通知与手动部署提示                                                     |
| [官服部署](../.github/workflows/deploy-production.yml)                      | 按镜像摘要更新[官服](../ops/production/README.md)，检查公网 API                |

## 客户端和官方内容发版

Release Please 根据改动路径维护一个发行 PR，客户端和官方内容分别计算版本。只有一方有待发改动时，合并 PR 只发布这一方。两边都有待发改动时，合并一次就会在同一提交上创建两个标签，客户端标签就绪后，工作流将该标签合入 `production` 并触发桌面客户端和生产镜像构建。npm 发布与生产分支合并并行，依次发布 SDK 和三个内容包。[发行版本清单](../.release-please-manifest.json)

| 要发布的内容 | 触发发行 PR 的例子                                                        | 合并发行 PR 后                                                                                                  |
| ------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 客户端       | 在桌面端提交 `fix(desktop): 修复退出时更新`                               | 创建 `arcadia-eternity-vX.Y.Z`，发布桌面安装包、差分清单、同版 SDK 和生产镜像                                   |
| 官方基础包   | 在 `packs/base/` 提交 `fix(base): 修正技能威力` 或 `feat(base): 添加精灵` | 更新基础包版本和 changelog，创建 `data-pack-base-vX.Y.Z` 并发布 `@arcadia-eternity/data-pack-base@X.Y.Z` 到 npm |

基础包只发布内容和推荐方案。默认环境 `@arcadia-eternity/environment-default`、120 资质环境 `@arcadia-eternity/environment-training-120` 和随机对战环境 `@arcadia-eternity/environment-random-battle` 各自发布 npm 归档，单向依赖精确版本的基础包。宿主维护随附名单。常规内容发行使用 `data-pack-base-vX.Y.Z` 协调整批版本，`pack-content` 校验四份独立归档，`publish-content` 先发布基础包，再发布各环境包。

默认、120 资质和随机对战环境在 `arcadiaShippedDependencies` 中锁定黄金十二宫、七宗炼狱、天宫四宿的相同 npm 精确版本。发行时写入 npm `dependencies`。构建 pack-loader 时，`scripts/prepare-shipped.mjs` 根据 `src/npm/shipped/lock.json` 和远征的 `standard-packages.json` 下载社区包并校验 SHA-512。校验通过的本地缓存可以离线复用。Web、桌面和服务器仍使用内置归档。

更新社区包时只提交版本、来源、摘要和环境配置，不提交 `.tgz`。影灵的幻视由 `packages/expedition/content/phantom/` 的源码和素材生成。修改后在仓库根目录执行 `node packages/pack-loader/scripts/prepare-shipped.mjs --update-phantom`，核对并提交更新后的摘要。

更新补充包时，先验证对应提交的 CI、发行标签和归档中的预构建效果。从 npm `dist.tarball` 下载归档，核对 `dist.integrity` 和发行版 `SHA512SUMS`，替换 `.tgz` 并同步 `lock.json` 中的提交、版本、下载地址及 SHA-512。每个环境的 `recipes[id]` 为 `digestJson({ ...arcadiaEnvironment, packages: { ...dependencies, ...arcadiaShippedDependencies } })`，其中基础包保持 `workspace:*` 占位，执行时单独校验所选基础包的材料摘要。调整入池范围或更换归档都需要重新核准摘要并随宿主发布。`pack-content` 会以完整依赖验证池内引用。

`node scripts/release-author-sdk.mjs pack-base /tmp/base` 只打包基础包。`RANDOM_BATTLE_VERSION=X.Y.Z node scripts/release-author-sdk.mjs pack-random /tmp/random` 可单独打包平衡修订，必须在已有对应正式内容的提交上构建，另选未使用的版本。独立归档仍锁定构建时的基础包版本。`publish-random` 校验 `environment-random-battle-vX.Y.Z` 标签。当前自动化只处理常规整批发行，独立打包不会更改宿主已选版本。

创作 SDK、基础包和各环境包须分别配置 npm 对 `arcadia-eternity/arcadia-eternity` 的 `release-please.yml` 的信任。自动发布和手动重试均从这个工作流进入。客户端单独发版时使用清单里已发布的内容标签。[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)

GitHub 为基础包保留发行草稿，玩家通过 npm 收到稳定版，GitHub 的公开桌面更新入口继续指向客户端。如果部分包已发布，优先在原 Actions run 中重跑失败任务。手动重试时，在 “Release Please” 的 `npm_tag` 填相同标签和首轮归档所在的 `verified_run_id`。工作流校验来源仓库、发行工作流、标签提交和归档哈希，再补发缺失的包。

独立打包时，在 Actions 中选择 **Package Desktop Client → Run workflow**。安装包使用所选提交的客户端版本和内容，保存在该次运行的 Artifacts 中。

每个平台和架构发布同一套客户端安装文件，每次发行另附一个跨平台的 `Arcadia-Eternity-Offline-Media-<version>.tar`，包含该版官方内容清单中的媒体。离线使用时，先安装对应平台的客户端，再在「环境」中导入资源缓存。缓存保存在用户数据目录，客户端升级时可继续使用。本地打包可运行 `pnpm --filter @arcadia-eternity/web-ui build:desktop:offline`，安装文件和资源包都位于 `packages/web-ui/release/`。

客户端和生产镜像打包时，官方包的数据、效果和依赖来自清单指定的内容标签。基础包的 Rolldown 配置、TypeScript 配置和编译器命令跟随客户端提交，避免旧内容引用已经迁移的工作区工具。

如果已发布客户端标签后才修复打包流程，在包含修复的 `main` 运行 “Release Desktop App”，填写原版本和原客户端标签。生产镜像在同一分支运行 “Build Production Docker Image”，填写不带 `v` 的原版本并勾选 `rebuild_release`。两者都从原标签读取客户端源码，用工作流所在提交的脚本准备内容。镜像构建成功后会自动触发官服部署。勾选 `stage_only` 时只构建候选镜像。

### Cloudflare R2 桌面发行

给发行 bucket 绑定公开的 HTTPS 自定义域名。在 GitHub Actions 的仓库 Variables 中设置 `DESKTOP_R2_PUBLIC_URL`、`DESKTOP_R2_ENDPOINT` 和 `DESKTOP_R2_BUCKET`。`DESKTOP_R2_PUBLIC_URL` 是用户访问的基地址，可以包含对象前缀，例如 `https://downloads.example.com/desktop`。`DESKTOP_R2_ENDPOINT` 使用 R2 控制台提供的 S3 API 地址。给发行 bucket 创建具备 Object Read & Write 权限的 R2 密钥，用仓库 Secrets `DESKTOP_R2_ACCESS_KEY_ID` 和 `DESKTOP_R2_SECRET_ACCESS_KEY` 保存两项凭据。

各平台并行上传到 GitHub Releases 和 R2 的 `v<version>/`。公开链接通过大小和差分 Range 验证后，`finalize-release` 发布文件清单并更新 `desktop-releases.json`。为索引保留源站的 `Cache-Control: no-store`，版本目录可长期缓存。

索引启用成功后，工作流按 SemVer 保留最高的三个完整版本，另外保护 `stable`、`preview`、本次发版和官网 `arcadia-web-manifest.json` 指向的版本。有其他桌面发版正在运行时跳过清理。清理前核对 GitHub 公开发行的文件名、大小、发行清单的 SHA-256 和清单中已有的文件 SHA-256。保留 Windows `.exe.blockmap` 供差分更新。未完成的目录和未知文件不参与清理。旧版安装包和离线资源改从 GitHub Releases 下载。

在仓库根目录配置相同的 R2 变量和 AWS 凭据，设置 `GITHUB_REPOSITORY` 并登录 `gh` 后，运行 `node scripts/prune-desktop-r2.mjs` 可预览待删对象。加 `--apply` 才会执行删除。无法确认索引或官网版本时终止清理，已启用的发行保持不变。

桌面打包和生产镜像读取 `DESKTOP_R2_PUBLIC_URL`。单独部署的 Cloudflare Pages 网站使用相同地址设置构建变量 `VITE_DESKTOP_R2_BASE_URL`，然后重新部署。启用前已经安装的客户端通过 GitHub 接收首次升级。

桌面客户端的环境页提供独立的「导入资源缓存」「导出资源缓存」入口。缓存包按 SHA-256 保存资源，安装后所有引用相同哈希的环境和内容包都能复用。导出环境时选中「附带已缓存的资源」，或在已安装内容包详情中选择「导出内容包和缓存资源」，可将清单引用且已缓存的资源一同打入 `.tar` 文件。接收者可以从对应的环境或内容包导入入口打开该文件。

正式桌面发行和生产服务端构建从该次提交的版本清单选择内容标签，分别暂存基础包和该标签包含的官方环境包。旧版两环境标签不混入工作区中的随机环境。日常开发使用工作区源码。

基础包和 Slow 示例的 `engines.arcadia` 默认使用 `^N.0.0`。根组件的 Release Please `generic` 条目读取两个 `package.json` 中的顶层 `x-release-please-start-major` 和 `x-release-please-end` 标记，只更新两者之间 `engines.arcadia` 的主版本号。客户端从 5.x 升至 6.0.0 时，两处范围都会变为 `^6.0.0`。同一主版本内发版时范围保持原值。Slow 示例的 SDK 依赖仍由根组件更新为完整客户端版本。`packs` 组件负责基础包和三个环境包的常规 npm 版本，单独发内容时保持客户端兼容范围。

内容需要指定最低客户端版本（如 `^6.2.0`）或同时支持多个主版本（如 `^5.9.0 || ^6.0.0`）时，在对应文件中删除两个标记并手动维护范围。恢复跟随客户端主版本的 `^N.0.0` 范围时，将两个标记放回 `engines` 对象两侧。

发往 `main` 的 PR 使用 GitHub 生成的合并提交进行检查。根目录 `package.json` 的客户端版本必须同时满足 `packs/base/package.json` 和 `examples/ugc/slow/package.json` 的 `engines.arcadia`。范围缺失、无效或不兼容时检查失败。手动维护范围时，在升级客户端版本的同一个 PR 中核对并按需更新范围。可在仓库根目录运行 `node scripts/check-arcadia-engine-ranges.mjs` 复查。

发行清单中的客户端或内容版本相对 PR 基准提交变化时，检查还会验证生产构建选用的基础包。内容版本保持原值时，从已有 `data-pack-base-vX.Y.Z` 标签读取基础包信息，标签缺失或其范围不兼容会阻止合并。内容版本更新时，要求新版本的标签尚未创建，并校验合并提交中的基础包版本和兼容范围。可在本地合并提交上运行 `node scripts/check-arcadia-engine-ranges.mjs . <PR 基准提交 SHA>` 复查。发行时仍会从实际基础包归档读取并检查其范围。

正式版桌面客户端会在后台下载兼容的官方基础包并更新两个官方预设，玩家也可以在内容包详情手动检查。独立服也会自动检查并热更新官方预设，固定版本和回滚见[服务端运行指南](guides/server-runtime.md#独立更新官方基础包)。

桌面当前使用 Electron。开发预览可使用网页包的 `build:desktop:preview`；正式发布入口要求完整 notices，详见[桌面宿主](guides/desktop-ugc-host.md)。本地开发物料和未签名预览分别记录验收结果。

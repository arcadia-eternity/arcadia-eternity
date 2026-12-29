# 版本与发行工作流

本页记录仓库中的工作流配置。`main` 是集成和发行分支。代码合入、CI 通过和正式发行分别记录。生产部署、SDK/npm 公开发行、签名安装版与升级验收继续由 #217／#219／#221／#242 跟踪。

| 工作流                                                                      | 配置职责                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [战斗检查](../.github/workflows/battle-baseline.yml)                        | 对 `main` 的 PR 和 push 按路径选择内核、服务端、网页、CLI 检查               |
| [Arcadia 版本兼容性](../.github/workflows/arcadia-engine-compatibility.yml) | 对发往 `main` 的 PR 检查合并后的引擎版本是否满足官方基础包和 Slow 示例的范围 |
| [Release Please](../.github/workflows/release-please.yml)                   | 基于 `main` 管理版本与发行，创建正式发行后触发 npm 发布及生产分支部署        |
| [生产镜像](../.github/workflows/build-production-image.yml)                 | 构建和推送生产 Docker 镜像                                                   |
| [客户端打包](../.github/workflows/package-desktop.yml)                      | 手动选择分支或标签，在 Actions 运行页下载四个原生目标的安装包                |
| [桌面发行](../.github/workflows/release.yaml)                               | 调用客户端打包工作流，将验证过的安装包与差分更新清单上传到 GitHub Release    |
| [包发布](../.github/workflows/publish-packages.yaml)                        | 由 Release Please 调用，按标签向 npm 发布创作 SDK、基础包或单个环境          |
| [开发镜像](../.github/workflows/build-docker.yaml)                          | 在 Actions 中手动运行 Build and Push Docker Image 构建开发镜像               |
| [开发通知](../.github/workflows/deploy-development.yml)                     | 镜像就绪通知与手动部署提示                                                   |
| [官服部署](../.github/workflows/deploy-production.yml)                      | 按镜像摘要更新[官服](../ops/production/README.md)，检查公网 API              |

合入 main 后，首次普通推送通过 [skip-duplicate-actions](https://github.com/fkirc/skip-duplicate-actions) 查找相同文件树的成功战斗检查。没有匹配结果或查询出错时，继续按路径执行检查。PR、强制推送、手动运行和重试不去重。

## 客户端和官方内容发版

[发行版本清单](../.release-please-manifest.json) 记录六条发行线。Release Please 按改动最多创建两个 PR。创作 SDK 单独发行，客户端和有改动的官方内容共用另一个 PR。各组件分别计算版本、生成标签。只有客户端标签会触发生产分支合并、桌面安装包和生产镜像构建。

| 组件           | 版本来源                                                                           | 标签                               |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| 客户端和服务端 | 根目录和 web-ui                                                                    | `arcadia-eternity-vX.Y.Z`          |
| 创作 SDK       | packages 下的 const、schema、protocol、interface、battle、pack-loader、content-dev | `content-sdk-vX.Y.Z`               |
| 基础包         | packs/base                                                                         | `data-pack-base-vX.Y.Z`            |
| 默认环境       | packs/environment-default                                                          | `environment-default-vX.Y.Z`       |
| 120 资质环境   | packs/environment-training-120                                                     | `environment-training-120-vX.Y.Z`  |
| 随机对战       | packs/environment-random-battle                                                    | `environment-random-battle-vX.Y.Z` |

### 日常发行

日常更新用 `pnpm release` 预览客户端和官方内容，核对组件后用 `pnpm release --merge`。两个发行命令都按提交号合并，随后退出。发布、桌面打包和生产部署在 Actions 中继续进行。已停用的 Toy 工作流会跳过。

- Release Please 选好基础包版本后，同一 PR 自动更新三个环境的 `dependencies` 和 pnpm 锁文件。已有环境发行保留原定版本，其余环境升补丁版。单独更新一个环境只发布这个环境。
- 环境源码用 `workspace:精确版本` 引用基础包，社区包用精确版本。发布时把工作区引用转换为普通 npm 版本。同批环境直接试装本次构建的基础包归档。独立环境仍对照先前发布的基础包。SDK 的最低版本由基础包的 `arcadiaSdkRange` 声明，使用新 API 前确认对应 SDK 可用。
- [社区依赖检查](../.github/workflows/environment-updates.yml) 独立运行，把三个环境的社区包升级集中到一个草稿 PR。复核上游变更和试装结果后合并。远征的社区包仍由 `packages/expedition/standard-packages.json` 管理。
- [随附组合](../packs/bundled-releases.json) 同批选定内容标签。客户端和生产镜像构建只读取真实标签。单独发布内容不会触发客户端打包。

### 社区包和基础包需要新 SDK 时

1. 用 `pnpm release:sdk` 预览，核对后执行 `pnpm release:sdk --merge`。七个 npm 包同版发布，模板和 Slow 示例同步更新。只改基础包和 Battle 回归测试不会触发 SDK 发行。
2. 确认 npm 上七个包都已发布，再更新社区包和基础包。基础包若依赖新 API，同步提高 `arcadiaSdkRange`。需要新宿主能力时还要核对下文的内容引擎兼容范围。
3. 社区包发布后更新官方环境的精确依赖。用 `pnpm release` 核对刷新后的版本，再执行 `pnpm release --merge`。这样只需打包一次客户端。

两个 PR 共用版本清单。每次推送到 main，Release Please 会基于最新提交刷新待发 PR，即使发行说明没有变化。SDK 发行不会推进 stable。若同一次工作流处理两次合并，SDK 和官方内容分别从各自标签构建和校验。

### 正式渠道

[stable](../releases/stable.json) 随发行 PR 生效，只记录引擎范围、修订号和精确版本，无需查询 npm。旧宿主仍可读取冻结的 [v1 清单](../releases/channels.json)。新宿主从官方 npm 获取所选版本的安装信息，下载时验证归档。npm 尚未同步时更新可能暂时失败，已安装内容保留，自动更新稍后重试。镜像不能授权新规则。旧的 preview 设置默认使用 stable。

`pnpm release:check` 离线核对本地版本和环境依赖。需要核对实际发布结果时用 `pnpm release:check --online`。`pnpm release:status` 和 `pnpm release:plan` 提供在线诊断，支持 `--json`。

手动选版或回退可用以下命令预览。加 `--write` 写入本地清单，每次修订号加一。跨基础包回退需要同时指定匹配的三个环境。已安装的较新基础包不会自动降级。

```sh
pnpm release:channel stable --published
pnpm release:channel stable --set training-120=7.4.1
```

### 验证和重试

运行 `pnpm test:prepare` 后，用 `RELEASE_TAG=environment-default-v7.3.0 node scripts/release-author-sdk.mjs pack-release /tmp/recipe` 在本地验证指定组件。替换为清单中的实际版本。该命令只打包，不创建标签。CI 另用 `pack-content` 对工作区的四个归档做可重复构建检查。

各 npm 包须配置对 `arcadia-eternity/arcadia-eternity` 的 `release-please.yml` 的[受信任发布](https://docs.npmjs.com/trusted-publishers/)。失败时优先重跑原任务，或在 Release Please 的 `npm_tag` 和 `verified_run_id` 填入同一组件的标签和归档任务编号。工作流核对来源、提交和归档摘要。旧联合发行请重跑原工作流。

独立打包时，在 Actions 中选择 **Package Desktop Client → Run workflow**。安装包使用所选提交的客户端版本和内容，保存在该次运行的 Artifacts 中。

每个平台和架构发布同一套客户端安装文件，每次发行另附一个跨平台的 `Arcadia-Eternity-Offline-Media-<version>.tar`，包含该版官方内容清单中的媒体。离线使用时，先安装对应平台的客户端，再在「环境」中导入资源缓存。缓存保存在用户数据目录，客户端升级时可继续使用。本地打包可运行 `pnpm --filter @arcadia-eternity/web-ui build:desktop:offline`，安装文件和资源包都位于 `packages/web-ui/release/`。

客户端和生产镜像打包时，官方包的数据、效果和依赖来自清单指定的内容标签。基础包的 Rolldown 配置、TypeScript 配置和编译器命令跟随客户端提交，避免旧内容引用已经迁移的工作区工具。

如果已发布客户端标签后才修复打包流程，在包含修复的 `main` 运行 “Release Desktop App”，填写原版本和原客户端标签。生产镜像在同一分支运行 “Build Production Docker Image”，填写不带 `v` 的原版本并勾选 `rebuild_release`。两者都从原标签读取客户端源码，用工作流所在提交的脚本准备内容。

### Docker 镜像

手动构建生产镜像默认勾选 `stage_only`，只推送 `candidate-<完整提交号>`。版本留空时使用源码包版本。要请求部署，取消勾选并选择对应的客户端标签，或按上文重建原标签。正式构建会核对包版本及标签指向的提交。

自动部署前会比对客户端标签和 `production` 的文件树。官服健康检查通过且目标仍匹配后，才将该摘要标为 `vX.Y.Z`、`production` 和 `latest`。旧构建迟到时保留候选镜像。手动回退见[官服说明](../ops/production/README.md)。

开发构建只发布 `dev-<完整提交号>`，默认分支另更新 `dev`。自托管服务如需跟随开发版，请使用 `dev`。原先的 `main` 和分支名标签不再更新，`latest` 只跟随正式部署。

### Cloudflare R2 桌面发行

给发行 bucket 绑定公开的 HTTPS 自定义域名。在 GitHub Actions 的仓库 Variables 中设置 `DESKTOP_R2_PUBLIC_URL`、`DESKTOP_R2_ENDPOINT` 和 `DESKTOP_R2_BUCKET`。`DESKTOP_R2_PUBLIC_URL` 是用户访问的基地址，可以包含对象前缀，例如 `https://downloads.example.com/desktop`。`DESKTOP_R2_ENDPOINT` 使用 R2 控制台提供的 S3 API 地址。给发行 bucket 创建具备 Object Read & Write 权限的 R2 密钥，用仓库 Secrets `DESKTOP_R2_ACCESS_KEY_ID` 和 `DESKTOP_R2_SECRET_ACCESS_KEY` 保存两项凭据。

各平台并行上传到 GitHub Releases 和 R2 的 `v<version>/`。公开链接通过大小和差分 Range 验证后，`finalize-release` 发布文件清单并更新 `desktop-releases.json`。为索引保留源站的 `Cache-Control: no-store`，版本目录可长期缓存。

索引启用成功后，工作流按 SemVer 保留最高的三个完整版本，另外保护 `stable`、`preview`、本次发版和官网 `arcadia-web-manifest.json` 指向的版本。有其他桌面发版正在运行时跳过清理。清理前核对 GitHub 公开发行的文件名、大小、发行清单的 SHA-256 和清单中已有的文件 SHA-256。保留 Windows `.exe.blockmap` 供差分更新。未完成的目录和未知文件不参与清理。旧版安装包和离线资源改从 GitHub Releases 下载。

在仓库根目录配置相同的 R2 变量和 AWS 凭据，设置 `GITHUB_REPOSITORY` 并登录 `gh` 后，运行 `node scripts/prune-desktop-r2.mjs` 可预览待删对象。加 `--apply` 才会执行删除。无法确认索引或官网版本时终止清理，已启用的发行保持不变。

桌面打包和生产镜像读取 `DESKTOP_R2_PUBLIC_URL`。单独部署的 Cloudflare Pages 网站使用相同地址设置构建变量 `VITE_DESKTOP_R2_BASE_URL`，然后重新部署。启用前已经安装的客户端通过 GitHub 接收首次升级。

桌面客户端的环境页提供独立的「导入资源缓存」「导出资源缓存」入口。缓存包按 SHA-256 保存资源，安装后所有引用相同哈希的环境和内容包都能复用。导出环境时选中「附带已缓存的资源」，或在已安装内容包详情中选择「导出内容包和缓存资源」，可将清单引用且已缓存的资源一同打入 `.tar` 文件。接收者可以从对应的环境或内容包导入入口打开该文件。

正式桌面发行和生产服务端构建按该次提交的离线组合逐个暂存基础包和环境。旧版两环境标签不混入工作区中的随机环境。日常开发使用工作区源码。

### 内容引擎兼容版本

[`packages/pack-loader/package.json`](../packages/pack-loader/package.json) 的 `arcadiaEngineVersion` 是内容引擎版本的唯一来源。内容包和环境包通过 `engines.arcadia` 声明支持的引擎范围。运行 `arcadia-content commands --json` 可查看已安装 SDK 的 `sdkVersion` 和 `engineVersion`。

- 客户端和 SDK 各自更新版本，只有 SDK 发行会同步示例和模板的 SDK 依赖。引擎版本和兼容范围保持不变。例如应用从 7.x 升至 8.0.0，引擎仍为 7.0.1，声明 `^7.0.0` 的包继续兼容。
- 只有内容运行能力变化时才手动更新引擎版本。向后兼容的新增能力提升次版本，使用新能力的包提高最低要求。破坏兼容性的变更提升主版本，并验证官方环境、基础包、随附社区包和 Slow 示例。
- 基础包依赖按 npm 版本范围独立解析。若基础包本身升级主版本，依赖旧主版本的包仍须核对兼容性。效果 API 使用 `arcadia.sdkApi`，联机协议使用 `PROTOCOL_VERSION`。

运行 `node scripts/check-arcadia-engine-ranges.mjs` 检查引擎版本与基础包、Slow 示例的范围。构建加载器时还会检查随附归档的引擎范围和基础包依赖。

发行清单中的客户端或内容版本相对 PR 基准提交变化时，检查还会验证生产构建选用的基础包。内容版本保持原值时，从已有 `data-pack-base-vX.Y.Z` 标签读取基础包信息，标签缺失或其范围不兼容会阻止合并。内容版本更新时，要求新版本的标签尚未创建，并校验合并提交中的基础包版本和兼容范围。可在本地合并提交上运行 `node scripts/check-arcadia-engine-ranges.mjs . <PR 基准提交 SHA>` 复查。发行时仍会从实际基础包归档读取并检查其范围。

桌面客户端可在内容包详情手动检查官方基础包。独立服按渠道刷新兼容的官方预设，固定版本和回滚见[服务端运行指南](guides/server-runtime.md#独立更新官方基础包)。

桌面当前使用 Electron。开发预览可使用网页包的 `build:desktop:preview`；正式发布入口要求完整 notices，详见[桌面宿主](guides/desktop-ugc-host.md)。本地开发物料和未签名预览分别记录验收结果。

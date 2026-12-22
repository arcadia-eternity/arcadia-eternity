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

[发行版本清单](../.release-please-manifest.json) 分别记录六条发行线。Release Please 把本批有改动的组件放进同一个发行 PR，分别计算版本、生成标签。合并会发布 PR 中的全部组件。多个 npm 任务可以并行，失败后按标签单独重试。只有客户端标签会触发生产分支合并、桌面安装包和生产镜像构建。

| 组件           | 版本来源                                                                           | 标签                               |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| 客户端和服务端 | 根目录和 web-ui                                                                    | `arcadia-eternity-vX.Y.Z`          |
| 创作 SDK       | packages 下的 const、schema、protocol、interface、battle、pack-loader、content-dev | `content-sdk-vX.Y.Z`               |
| 基础包         | packs/base                                                                         | `data-pack-base-vX.Y.Z`            |
| 默认环境       | packs/environment-default                                                          | `environment-default-vX.Y.Z`       |
| 120 资质环境   | packs/environment-training-120                                                     | `environment-training-120-vX.Y.Z`  |
| 随机对战       | packs/environment-random-battle                                                    | `environment-random-battle-vX.Y.Z` |

### 环境选版

- 基础包发布时将 battle 和 const 的工作区引用转换为 `arcadiaSdkRange`。使用新 API 时先确认对应 SDK 已上线，再调整最低版本。内容运行能力仍由 `engines.arcadia` 声明。
- 每个环境在自己的 package.json 里用 `arcadiaBaseVersion` 锁定已发布基础包，用 `arcadiaShippedDependencies` 锁定社区包。工作区开发可使用本地基础包。独立打包时会下载锁定的 npm 基础包并验证环境规则、预构建效果和完整依赖。
- `arcadiaApproval` 保存该环境的社区包来源、提交、SHA-512 和配方摘要。摘要覆盖环境声明和全部依赖，基础包使用 `workspace:*` 占位，实际基础包版本及材料另行校验。更新规则后重新核对摘要。旧版宿主的 lock.json 保留为离线兼容基线。远征仍由 standard-packages.json 单独管理。
- [社区包检查](../.github/workflows/environment-updates.yml) 每日及手动检查三个环境，按环境生成草稿 PR。检查 npm 兼容范围、GitHub 发行标签和 SHA512SUMS，下载后复核 SHA-512，再对已发布基础包试装。合并前复核上游 CI 和效果变更。手动检查可运行 `node scripts/update-environment-pins.mjs environment-default`，它会改写对应清单。只提交清单，不提交归档。
- 桌面、服务器和启用网页安装的客户端按当前基础包和引擎版本读取所选渠道的精确环境版本。新配方必须经官方 npm 环境包核准，镜像和本地项目不能自行授予权限。新下载的核准材料在当前进程内复用。离线启动仍需可用的内置组合。
- [离线组合](../packs/bundled-releases.json) 独立指定客户端和生产服务器随附的四个标签。迁移时沿用旧的 7.3.0 联合标签。升级离线组合时选用已发布的标签，三个环境必须都支持组合中的同一个基础包。可以单独更换环境标签。更新线上环境无需改这份文件。

### 发行状态和内容渠道

- `pnpm release:status` 对照六条发行线的工作区版本、本地 Git 基准、npm 最新版、本地渠道和 main 渠道。客户端不查 npm。源码差异包含未忽略的新文件，仅供判断变更范围。缺少基准标签时先检查本地标签是否齐全。
- `pnpm release:plan` 按 SDK、基础包、可并行的三个环境列出建议，客户端独立列出。建议版本按对应路径从基准标签以来的提交估算，破坏性变更升主版本，feat 升次版本，其他变更按补丁估算。未提交的改动无法推断提交类型。最终版本以 Release Please 的 PR 为准。两个查询都支持 `--json`。远征继续单独选版。
- `pnpm release:check` 联网只读检查 SDK 七包统一版本、基础包要求、工作区配方、社区包锁定值以及 stable 的 npm 元数据和完整性声明。下载归档时还会校验实际字节。

[正式清单](../releases/channels.json) 只维护 stable。候选组合在 PR 里验证，合并到 main 后生效，无需部署预览服务。旧的 preview 配置在没有独立 preview 数据时读取 stable。桌面安装包更新渠道独立管理。

基础包或环境通过 Release Please 完成 npm 发布后，触发[依赖检查](../.github/workflows/environment-updates.yml)，每天也会复查。基础包升级时，对兼容的环境分别试装并提出依赖更新草稿 PR。三个环境锁定同一基础包且对应版本都已发布后，自动提出正式清单草稿 PR。同一基础包下可以单独更新环境。请审核差异和工作流记录后再合并。自动化需要仓库允许 GitHub Actions 创建 PR。

以下命令默认只预览。第一条按仓库记录的已发布版本选版，第二条示范手动选版。可重复使用 `--set` 同时指定 `base`、`builtin-server`、`training-120`、`random-battle`。

```sh
pnpm release:channel stable --published
pnpm release:channel stable --set training-120=7.3.1
```

加 `--write` 只更新本地清单。回退时手动选择已验证的旧版本组合，保持修订号递增。每个清单 PR 相对 main 增加一次修订号。

支持该机制的宿主从 main 读取清单。清单缺失、校验失败或当前基础包与选版不符时，不会改用 npm latest。离线启动依赖内置或已安装的内容。切换渠道不会自动降级已安装的基础包，跨基础包回退仍需单独处理。

### 验证和重试

运行 `pnpm test:prepare` 后，用 `RELEASE_TAG=environment-default-v7.3.0 node scripts/release-author-sdk.mjs pack-release /tmp/recipe` 在本地验证指定组件。替换为清单中的实际版本。该命令只打包，不创建标签。CI 另用 `pack-content` 对工作区的四个归档做可重复构建检查。

各 npm 包须配置对 `arcadia-eternity/arcadia-eternity` 的 `release-please.yml` 的[受信任发布](https://docs.npmjs.com/trusted-publishers/)。失败时优先重跑原任务，或在 Release Please 的 `npm_tag` 和 `verified_run_id` 填入同一组件的标签和归档任务编号。工作流核对来源、提交和归档摘要。旧联合发行请重跑原工作流。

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

# 创意工坊分发

创意工坊只做索引和发现。内容的权威来源是作者的 Git 仓库或 npm 包，安装、依赖解析和锁定都交给 npm。

## 来源

一个工坊项目声明 `name`（`package.json` 的包名）和一个 `source`：

| 来源        | 声明                                                                 | 依赖写法                                             | 版本来源                |
| ----------- | -------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------- |
| Git（默认） | `"source": { "type": "git", "url": "https://github.com/作者/仓库" }` | `git+https://github.com/作者/仓库.git#semver:^1.0.0` | 仓库的 `v<版本>` 标签   |
| npm         | `"source": { "type": "npm" }`                                        | `^1.0.0`                                             | npm Registry 的版本列表 |

Git 来源支持任意 HTTPS Git 仓库。依赖写法就是 npm 的 [Git URL 依赖](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#git-urls-as-dependencies)，`#semver:` 由 npm 按标签解析，锁文件记录 `#<commit>`。也可以写 `#<40 位 commit>`；分支名、SSH 地址和带凭据的地址都不接受。Git 包和 npm 包可以互相依赖，同名包是否去重由 npm 决定。

GitHub Release 附件等 HTTPS `.tgz` 地址也可作为依赖写法，锁文件记录地址与 SHA-512，但工坊不把它作为默认路径，也不为它提供版本发现。

## 发行分支

源码留在作者的工作分支。`arcadia-content pack --release` 构建并在干净的消费者项目中验收归档。本地发行时，先用 `git remote get-url --push --all "$remote"` 列出所有推送目标。每个地址都须获授权，有任何地址未经授权或无法确认时停止推送。确认后运行 `arcadia-content release git "$archive" --remote "$remote" --push`，向独立的 `release` 分支提交归档并打 `v<版本>` 标签。

- 发行提交只含归档文件，不含 `scripts`、`devDependencies` 和 `workspaces`。npm 安装 Git 依赖时只要有 `build`、`prepare` 等脚本就会先安装开发依赖再构建，去掉后它直接使用已构建的文件。
- 提交说明带 `Source-Commit: <源码 commit>`。源码分支不打版本标签，因为 npm 会把任何以版本号结尾的标签当作版本。
- 同一版本的标签已存在时拒绝发行，已有标签从不移动。命令不改动源码分支、索引区和工作区。

模板工作流 `release-pack.yml` 从源码分支手动触发：校验版本标签未被占用，构建并验收归档，再以 `contents: write` 推送发行分支和标签；可选把同一归档发布到 npm。

## 工坊封面

内容包和独立环境都可在源码项目根目录提交 `workshop-cover.png`。文件名须全小写，图片须为静态 PNG，最大 1 MiB，宽高各不超过 4096 像素。`arcadia-content pack` 和 `pack --release` 会检查该文件并把原始字节放在归档根目录，即使 `package.json` 的 `files` 未列出它。发行工作流用同一归档发布 npm 包和 Git 发行标签。

打包时自动从原图生成归档根目录的 `workshop-cover-thumb.png`。缩略图保持宽高比，不放大原图，宽高各不超过 480 像素，最大 64 KiB。复杂图片会缩小到符合大小限制，源码项目中的同名缩略图不会进入归档。

工坊按所浏览的发行版本读取封面。公开 npm 包和公开 GitHub 仓库可通过版本限定的 jsDelivr 文件地址展示封面。旧版本可继续使用当时的原图，新版本会提供缩略图。没有封面的版本使用默认图案。更换或移除封面时提交原图变更并发布新版本即可，无需修改工坊收录声明。

已经安装的 SDK 可能早于本指南中描述的功能。检查项目锁定版本和实际归档。旧项目可按[增量更新步骤](ugc-authoring-agent/references/tool-workflows.md#refresh-an-existing-project)升级 SDK 和工作流。需要通过 MCP 获取封面及收录步骤时，读取 `author_reference` 的 `workshop` 主题。

## 安装与锁定

桌面客户端打开工坊时会在本机运行 `git --version`。若未检测到 Git，可按[官方安装指南](https://git-scm.com/install/)安装，然后切回客户端。客户端会自动重新检测，也可在项目详情点击「重新检测」。如果安装时更改了 PATH，请完全退出并重新打开客户端。Git 来源的项目和含 Git 依赖的 npm 包需要宿主能运行 Git；纯 npm 包可以正常安装。

所有 npm 调用显式设置 `allow-git=all` 和 `allow-remote=all`（npm 12 默认均为 `none`），并保持 `--ignore-scripts`。

- 环境文档的 `packages` 和发行包的依赖接受 npm 版本范围、上述 Git 写法、HTTPS 归档地址，以及宿主捕获的 `file:candidates/*.tgz`。
- 锁文件中 Git 来源的 `resolved` 必须带 40 位 commit；其他 HTTPS 来源必须带 `integrity`。分支 HEAD 不会进入锁文件。
- 已安装的包按锁定来源核对声明：Git 写法要求仓库一致且版本满足范围，归档写法要求地址一致。
- 显式工坊安装用 `name@<依赖写法>` 获取精确版本，再要求根包及依赖图中所有被索引收录的项目都来自其声明的来源（`WORKSHOP_SOURCE_MISMATCH`）。官方基础包由宿主自带的副本提供，不参与核对。

## 索引

官方索引是 [arcadia-workshop](https://github.com/arcadia-eternity/arcadia-workshop) 仓库合并后发布的 `index.json`，只含项目声明和撤销列表，不含版本和摘要。项目经 PR 审核收录，`arcadia-content registry check` 检查声明和最近版本，`registry build` 生成站点。客户端经 HTTPS 读取，依次尝试 Pages 和 jsDelivr 镜像，信任 GitHub 托管本身，不使用签名快照。

官方仓库在[分组迁移 PR #8](https://github.com/arcadia-eternity/arcadia-workshop/pull/8) 合并前使用 `projects/<id>.json`。合并后，资料包使用 `projects/packages/<id>.json`，独立环境使用 `projects/environments/<id>.json`。新版 SDK 同时读取分组和原有的平铺路径，也适用于保留平铺布局的第三方仓库。它检查文件名、类型以及全局 ID 和包名的唯一性。发布的 `index.json` 继续按旧规则以文件名排序，并保留原有格式。

分组迁移合并后，官方仓库的适配器会在临时目录校验并展平声明，供仍锁定旧 SDK 的 `registry build` 和 `registry check` 使用。待新版 SDK 发布并更新 CI 中的 SDK pin 后，可直接读取按类型分组的目录。适配器仅供仓库工具过渡，客户端继续读取同一站点产物。

- 版本列表在显示时实时读取：npm 来源读 Registry 元数据；Git 来源在桌面和服务端用 `git ls-remote --tags`，浏览器用 jsDelivr 的 GitHub 元数据接口（只支持 github.com 仓库，且可能滞后）。
- 索引离线时显示缓存，但缓存不能授权显式安装。
- 撤销按包名和精确版本（或 `*`）匹配。桌面和服务端的受管安装或环境应用执行工坊策略，已准备的环境仍可使用。MCP 创作会话的检查范围见[创作工坊流程](ugc-authoring-agent/references/workshop.md#maintain-and-consume-a-listing)。
- 第三方索引是同格式的 HTTPS 地址：桌面由用户按地址和标识添加，独立服由 `ARCADIA_WORKSHOP_REGISTRIES` 配置 `[{ "id", "site" }]`。独立服只经 HTTPS 访问公网地址，安装前检查 Git 来源和配方锁中的 Git 主机。

## 网页安装与本地对战

在内置基础包的网页版打开「创意工坊」并选择发行版本。安装内容包时，选择此浏览器中的已有环境并点「加入环境」，或选「新建环境」、输入名称并点「创建并加入」。已有环境保留原来的直接依赖和规则，安装器根据 npm 锁文件准备新版本。安装环境发行包时点「安装到此浏览器」，使用作者的配方创建独立环境。安装完成后点击「本地对战」，也可以在队伍编辑器的环境选择器中选择该版本并编队。安装按网页来源保存在 IndexedDB，刷新后可继续使用。清除该站点数据会移除安装。

桌面工坊和资源库从本地客户端的可编辑环境中选择目标，也可新建环境。要安装到连接的服务器，管理员在「环境」的服务器环境库中选择「安装到服务器」，确认目标服务器、项目和发行版本。内容包可加入指定的未发布环境，或随新环境一起创建。环境发行包在服务器上按配方创建独立环境。准备好的环境可由管理员另行发布。连接旧版服务器时，内容包只能加入服务器上已有的可编辑环境。

网页按 `npm-shrinkwrap.json`、`package-lock.json` 的顺序读取环境发行包的 npm 锁。安装器按锁定的包版本、来源和 `node_modules` 位置重放，并校验归档完整性。遇到无锁依赖时，浏览器在 Worker 中用 UPM 解析，校验依赖布局后将结果保存为 npm 格式的锁，供环境编辑和房间重建使用。普通依赖可以有多个版本，Arcadia 内容包、项目 ID 或命名空间在同一对战环境中各只能注册一次。官方基础包使用网页内置版本，须满足发行声明。

网页支持公开 npm 包、允许跨域读取的 HTTPS 归档、环境包内的 `file:candidates/*.tgz` 和公开 GitHub 发行。GitHub 发行按标签解析到提交，锁文件记录提交。安装期间只读取发行资料和预构建文件，生命周期脚本和作者模块均不执行。准备完成后，玩法、预构建 Effect 和包内媒体一起写入 IndexedDB。本地对战由 Battle Worker 加载已保存的 Effect。

安装在同源窗口 `workshop-install.html` 中运行。网页需要 HTTPS，开发可用 localhost。安装结果会回到原工坊页，安装窗口随后关闭。

## 提交收录申请

发行后，在项目目录运行 `arcadia-content workshop submit --id <owner.project>`。如果发行到了公共 npm Registry，加上 `--npm`。可以显式传入项目目录，也可以沿用 `workshop declare` 的 `--title`、`--summary`、`--author` 和 `--tag` 参数。

命令沿用 `workshop declare` 的发行检查。至少有一个版本通过后，输出官方 GitHub 收录表单的 URL；在交互终端中会尝试打开浏览器。表单会根据声明中的项目名称预填 Issue 标题。声明过长时仍会预填标题，请把输出中的 `declaration` 对象完整复制到表单的声明字段。

作者可在 GitHub 上编辑 Issue 标题、填写可选的「给审核者的备注」，核对声明后自行提交 Issue。标题和备注留在公开 Issue 中。`--summary` 设置声明中的项目简介，收录后由工坊展示。维护者通过 PR 审核和收录项目。

自动化使用 `arcadia-content workshop submit <directory> --id <owner.project> --no-open`，按需加 `--npm`。标准输出为一个 JSON 对象。预检通过时退出码为 `0`，输出包含 `declaration`、`file`、`check`、`registry`、`url` 和 `requiresPaste`。`requiresPaste` 为 `true` 时使用 `JSON.stringify(declaration)` 生成可粘贴到表单的 JSON。没有通过检查的版本时，退出码为 `1`，输出包含 `declaration`、`file`、`check`、`registry` 和 `error`，其中 `error.code` 为 `WORKSHOP_RELEASE_REQUIRED`。根据 `check.diagnostics` 修复后再提交。参数或声明无效时，错误发往标准错误流。

桌面宿主可通过 `@arcadia-eternity/content-sdk/workspace` 调用 `prepareWorkshopIssueSubmission(directory, { id, npm })` 获取同一结果，由宿主打开表单。

`arcadia-content workshop declare` 仍可用于生成声明和查看发行检查结果。

新版命令均通过 `file` 建议官方迁移后的分组路径。迁移合并前，手动 PR 继续使用 `projects/<id>.json`。旧版 CLI 在迁移后仍可能建议平铺路径，请以目标分支的实际布局为准。Issue 表单接收同一份 `declaration` JSON，路径由审核流程决定。

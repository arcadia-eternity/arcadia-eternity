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

源码留在作者的工作分支。`arcadia-content pack --release` 构建并在干净的消费者项目中验收归档，再由 `arcadia-content release git <归档> --push` 把归档内容提交到独立的 `release` 分支并打 `v<版本>` 标签：

- 发行提交只含归档文件，不含 `scripts`、`devDependencies` 和 `workspaces`。npm 安装 Git 依赖时只要有 `build`、`prepare` 等脚本就会先安装开发依赖再构建，去掉后它直接使用已构建的文件。
- 提交说明带 `Source-Commit: <源码 commit>`。源码分支不打版本标签，因为 npm 会把任何以版本号结尾的标签当作版本。
- 同一版本的标签已存在时拒绝发行，已有标签从不移动。命令不改动源码分支、索引区和工作区。

模板工作流 `release-pack.yml` 从源码分支手动触发：校验版本标签未被占用，构建并验收归档，再以 `contents: write` 推送发行分支和标签；可选把同一归档发布到 npm。

## 安装与锁定

Git 来源需要宿主安装 Git，缺少时报 `GIT_REQUIRED`。所有 npm 调用显式设置 `allow-git=all` 和 `allow-remote=all`（npm 12 默认均为 `none`），并保持 `--ignore-scripts`。

- 环境文档的 `packages` 和发行包的依赖接受 npm 版本范围、上述 Git 写法、HTTPS 归档地址，以及宿主捕获的 `file:candidates/*.tgz`。
- 锁文件中 Git 来源的 `resolved` 必须带 40 位 commit；其他 HTTPS 来源必须带 `integrity`。分支 HEAD 不会进入锁文件。
- 已安装的包按锁定来源核对声明：Git 写法要求仓库一致且版本满足范围，归档写法要求地址一致。
- 显式工坊安装用 `name@<依赖写法>` 获取精确版本，再要求根包及依赖图中所有被索引收录的项目都来自其声明的来源（`WORKSHOP_SOURCE_MISMATCH`）。官方基础包由宿主自带的副本提供，不参与核对。

## 索引

官方索引是 [arcadia-workshop](https://github.com/arcadia-eternity/arcadia-workshop) 仓库合并后发布的 `index.json`，只含项目声明和撤销列表，不含版本和摘要。项目经 PR 审核收录，`arcadia-content registry check` 检查声明和最近版本，`registry build` 生成站点。客户端经 HTTPS 读取，依次尝试 Pages 和 jsDelivr 镜像，信任 GitHub 托管本身，不使用签名快照。

- 版本列表在显示时实时读取：npm 来源读 Registry 元数据；Git 来源在桌面和服务端用 `git ls-remote --tags`，浏览器用 jsDelivr 的 GitHub 元数据接口（只支持 github.com 仓库，且可能滞后）。
- 索引离线时显示缓存，但缓存不能授权显式安装。
- 撤销按包名和精确版本（或 `*`）匹配，安装和保存环境时拒绝已撤销版本；已准备的环境仍可使用。
- 第三方索引是同格式的 HTTPS 地址：桌面由用户按地址和标识添加，独立服由 `ARCADIA_WORKSHOP_REGISTRIES` 配置 `[{ "id", "site" }]`。独立服只经 HTTPS 访问公网地址，安装前检查 Git 来源和配方锁中的 Git 主机。

浏览器只浏览和选择版本，安装由桌面、CLI/MCP 或独立服管理 API 完成。作者用 `arcadia-content workshop declare` 生成收录声明。

# 工作区与服务器管理

内容工作区、服务器实例和环境绑定分别表达所有权与使用关系。桌面可信页面通过私有 IPC 调用管理服务，远程桌面/配套网页通过认证 HTTP 调用相同服务。普通玩家只能读取公开目录；玩家登录、持有本地 UID、使用桌面客户端都不会自动获得远程管理权。

本页描述当前未发行工作树的实现接口与运行要求。正式桌面安装包、跨平台升级、真实 SMTP/GitHub 和生产部署需要对应验收证据，不能由单元测试代替。完整范围见 #273、#274、#214、#243、#244、#209、#217、#220。

## 所有权与持久化

| 资源                                    | 权威来源               | 使用方式                                                      |
| --------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| 环境 npm 项目、标准依赖锁、当前安装     | ContentWorkspace 文件  | 每个环境一个持久化项目，运行中对局持有独立的已加载内容        |
| serverId                                | data-dir/identity.json | 与数据库中的服务器身份校验，重启保持、克隆重建                |
| 服务器配置、默认环境绑定                | SQLite 或 PostgreSQL   | ServerInstance 持久保存自己的选择                             |
| EnvironmentBinding                      | 同一个业务数据库       | 引用 workspace/environment/version，区分 desired 与 effective |
| 账号、管理主体/授权、任务、审计、保留根 | 同一个业务数据库       | 服务端查询与事务，客户端不直接连接数据库                      |
| 房间、席位、游戏会话、运行 Worker/租约  | 当前进程               | 停机后失效；不会从数据库标志自动复活                          |

一个工作区只有一个写入 owner。客户端开服使用客户端已有安装材料与工作区，不重复安装服务器副本；托管子进程经私有通道访问桌面 owner。独立服务器持有自己的工作区。客户端本地游玩选择、服务器默认绑定、管理目标分别保存。

环境沿用 JSON/Zod 与标准 npm lock，旧 v1 调试环境可读取为共享模型。准备完成表示静态材料可装配，不等于作者逻辑通过全部运行验证，也不自动公开。安装与准备不得执行作者安装/构建脚本、模块入口或 Effect 工厂。官方维护服务不执行第三方作者代码；社区服可显式通过 `--allow-third-party-execution` 或 `ARCADIA_ALLOW_THIRD_PARTY_EXECUTION=1` 承担其批准环境的权威执行。

取得第三方内容与执行第三方代码分别授权。`--allow-third-party-content` 只开放取得/准备内容，不授予服务器权威执行；`--allow-third-party-execution` 同时开放内容取得，并允许社区宿主使用受信工具静态编译其作者 Effect。未允许执行的宿主要求预构建材料，不运行作者仓库脚本，也不凭包名推定内容可信。

## 配置与初始化

运行时为 Node 24。默认玩家模式是 guest，管理存储默认 SQLite：

```sh
pnpm build:prod
node dist/cli.js server --host 127.0.0.1 --port 8102 --data-dir /srv/arcadia
```

数据目录默认是当前目录下的 `.arcadia-server`。第一次启动在 `identity.json` 保存 serverId，在 `server.sqlite` 初始化数据库，并在 `workspace/` 保存内容工作区。目录应位于持久卷；SQLite 文件不要放网络共享文件系统。

普通 CLI 首次启动还会创建并公开一个 `builtin-server` 默认 binding，因此创建私人房间和普通匹配可以立即使用。这个一次性初始化状态与 binding 一同持久化；后续管理员清空默认选择、停用或删除 binding 后，重启不会恢复它。已有服务器记录不会被追溯性自动发布，可在管理面板中保存并应用环境，再建立服务器绑定。

| 配置                                                            | 含义                                                 |
| --------------------------------------------------------------- | ---------------------------------------------------- |
| `--data-dir` / `ARCADIA_DATA_DIR`                               | 服务器身份和默认数据库/工作区的持久根目录            |
| `--workspace-root` / `ARCADIA_WORKSPACE_ROOT`                   | 可选的工作区位置                                     |
| `--server-id` / `SERVER_ID`                                     | 可选显式身份；必须与已有 identity.json 一致          |
| `STORAGE_DRIVER=sqlite`、`SQLITE_PATH`                          | 本机 SQLite，路径默认 data-dir/server.sqlite         |
| `STORAGE_DRIVER=postgres`、`DATABASE_URL`                       | 标准 PG 连接；不再使用 Supabase SDK 或 service key   |
| `--public-origin` / `PUBLIC_ORIGIN`                             | 访问者看到的配套网站 origin，与监听地址分开          |
| `CORS_ORIGIN`                                                   | 允许的确切浏览器来源，生产管理应使用 HTTPS           |
| `--content-sources` / `ARCADIA_CONTENT_SOURCES`                 | 宿主维护的来源注册表 JSON 文件                       |
| `--npm-registry` / `ARCADIA_NPM_REGISTRY`                       | 托管环境使用的 HTTPS npm registry                    |
| `--offline-content` / `ARCADIA_OFFLINE_CONTENT=1`               | 只用本机来源与已有 npm 缓存                          |
| `--management-require-tls` / `MANAGEMENT_REQUIRE_TLS`           | `true` 在应用内检查 TLS，`false` 由部署入口负责      |
| `--management-cookie-same-site` / `MANAGEMENT_COOKIE_SAME_SITE` | 管理会话 Cookie 的 `lax`（默认）、`strict` 或 `none` |
| `MANAGEMENT_TRUSTED_PROXY_IPS`                                  | TLS 代理的确切 IP 地址，逗号分隔                     |

未指定 driver 而已有 DATABASE_URL 时兼容使用 PG。SQLite 与 PG 的相互冲突配置会报错；改连接字符串不会迁移数据。PG 支持不意味着多节点工作区管理已实现。

SQLite 与 PostgreSQL 共用 Kysely 查询和业务合同。G3 仍要求配置邮箱 OTP 和 GitHub App 两条恢复路径，数据库种类不会删减账号功能。Guest 服务器不需要玩家登录提供商，但仍能初始化管理 owner。

### 宿主内容来源

环境保存在 `environments/<id>/` 的 npm 项目中。`package.json.dependencies` 指定包和版本范围，`arcadiaEnvironment` 保存名称、规则和来源。管理 API 的 `packages` 是 dependencies 的视图，`sources` 引用宿主来源注册表中的包名。来源文件是包名到描述对象的 JSON，例如：

```json
{
  "@example/community-pack": {
    "kind": "archive",
    "file": "/srv/arcadia-content/community-pack.tgz"
  }
}
```

支持的描述为 `archive {file}`、`directory {directory}`、`url {url, integrity?}`、`git {url, commit, artifactPath?}`。来源内 package.json 的包名必须与登记键一致。Git 使用 HTTPS 与完整固定提交 ID；URL 使用 HTTPS，不能包含用户密码。源仓库需要预构建产物时，`artifactPath` 指向其发布产物目录，不能指定构建命令。注册表路径和本机路径由宿主 CLI 配置，远程管理请求只引用已登记包名。

```sh
node dist/cli.js server --data-dir /srv/arcadia \
  --content-sources /srv/arcadia/content-sources.json \
  --npm-registry https://registry.npmjs.org/ \
  --allow-third-party-content
```

应用复用环境的标准锁文件，以 `--ignore-scripts` 解析并安装依赖，校验通过后替换同一环境的当前安装。提交前失败或取消，原配置和安装保持不变。系统不创建可选历史版本。`.arcadia-prepared.json` 仅记录当前准备结果，不决定服务器使用哪个版本。离线模式拒绝新的远程 Git/URL 获取；本地归档/目录可继续使用，但 npm 所需依赖必须已在缓存中。私有 registry 凭据通过受保护的 `ARCADIA_NPM_USERCONFIG` 文件提供，不进入来源文件、公开环境或分享包。

桌面客户端启动时可传入 `--content-sources <JSON 文件>`，例如在 macOS 上使用 `open -a "Arcadia Eternity" --args --content-sources /path/to/sources.json`。省略参数时沿用本机包库已有的 `content-sources.json`。客户端在启动时读取一次，修改清单后须重新启动。独立服务器也在启动时读取运维指定的清单。

环境编辑器的“按包名查找”（`sources`）可以引用已登记来源；未登记但已有安装材料时，使用唯一已安装版本，有多个版本时须明确指定版本或登记来源。

**浏览器包库。** 从“环境”或“创作”进入“浏览器包库”。可安装指定版本的 npm 包、HTTPS 发行归档、公开 GitHub 仓库的完整提交（可选预构建包目录），也可选择本地 `.tgz`、`.zip` 或桌面端附带缓存的内容包 `.tar`。网络来源需允许浏览器跨域读取。工坊和包库都可以选择“仅加入包库”。基础包仍由网页发行版单独管理。

不同版本可以共存。同名同版本的文件冲突时会保留原安装。环境详情中的“保存到包库”和“用于其他环境”会带上所选内容包的锁定依赖。加入只读环境会创建可编辑副本。卸载包库版本或删除来源环境不会删除其他环境已经使用的文件。浏览器包库与环境都保存在当前站点，清除站点数据前请导出需要保留的环境。

**环境分享。** “导出环境”携带环境配置、npm 锁文件，以及本地构建和 ZIP 内容包准备时的归档。有在线依赖时，可以选择随文件附上公共依赖，私有来源的依赖可按包勾选。默认只记录在线依赖的锁定版本、地址和完整性摘要。环境只记录是否使用内置基础包，导入时由接收方客户端或服务端提供，旧文件中的基础包也按此规则处理。接收端检查各包的 `engines.arcadia` 兼容范围，超出范围时拒绝导入。导入窗口只列出接收端缺少的依赖，可允许下载公共包或手动补充匹配的 `.tgz`。包引用的外部媒体仍按其资源地址加载。

浏览器和桌面端可以互相导入环境 JSON。选择“附带已缓存的资源”会导出 TAR，只包含该环境和皮肤引用的已缓存资源。也可以单独导出、导入资源缓存。归档按 SHA-256 去重，不携带原站点的 URL 映射。浏览器导入时也会按摘要复用包库文件。

导入时如遇标识重复，填写“新环境标识”即可保留两份。导入产生独立的可编辑环境，原有订阅保持不变。浏览器只能加载带有预构建效果的代码包。旧版浏览器保存的环境可能缺少原始依赖文件，导出时会尝试按锁文件恢复公开 npm 或 GitHub 依赖，其他来源需要重新安装。

导入的包由新环境持有。本机环境详情的“用于其他环境”会复制所选归档和已解析的依赖，可以选择已有环境或新建环境。复制时会核对归档摘要，目标已有冲突材料时保留原安装。删除来源环境后，目标环境可继续使用。复制带本地归档的环境可继续编辑其副本。

桌面应用复用 `ManagedProjects` 的来源获取、标准锁和安装管线，完成后将校验后的材料提交到环境的持久 npm 项目。托管服务器通过私有桥访问桌面 owner 的同一工作区。应用管理环境不会改变客户端本地游玩选择。

## 内容与环境入口

`/environments` 管理环境，有多个来源时，环境目录按已应用版本归并本机、网页内置、部署服务器和当前房间的环境。版本指纹涵盖对战材料、生效规则、展示清单和包内媒体文件。同 ID 的不同版本分别列出，缺少指纹的来源单独显示。选择环境后自动打开可用详情，可编辑的工作区优先。本机与托管服务器共用工作区时，一处编辑即可，并可在同页调整服务器使用设置。多个独立工作区都有可写副本时，可直接编辑指定副本，保存校验该工作区的草稿版本。队伍和仓库保存所选版本。来源不可用时，只有版本指纹相同的副本可以接管。本机环境库无需启动服务器，选择“本地使用”后供队伍展示、本地对战和个人环境分享使用。桌面端从大厅或本机环境库进入“创作工坊”页（`/creation`），在同一列表中管理创作包和本地包，可编辑、构建与试战源项目，也可浏览已安装版本；“环境”管理依赖、版本与配置。作者构建产物可通过“用于环境”进入目标环境的依赖编辑，不自动切换环境。首次使用会将旧的本地启用组合复制为具名默认环境，后续持久保存所选环境，切换不改变已捕获的对局材料。当前选用的环境须先切换后才能删除。服务器使用设置管理服务器自身工作区，不按同名标识隐式绑定本机环境；跨工作区通过导出、导入转移。远程服务器的普通访问只读取公开目录，管理员认证后提供环境编辑、导入、导出、任务和服务器使用设置。房间内容保持只读。

导入入口位于环境列表，导出针对当前选中环境的已准备版本。导入环境不自动添加服务器绑定或公开发布。服务器列表和管理概览仅链接到内容页，旧 `/management?tab=environments` 地址重定向到对应位置。

内容页只加载环境、服务器绑定和相关任务，不加载账户、对局或审计数据。任务以抽屉打开，不卸载环境编辑器。有未保存的环境修改时，更换环境、切换位置或离开页面需确认放弃；无修改时直接切换。导入在独立弹窗中预览文件并确认，服务器使用设置跟随当前选中的环境。远程认证失效后退出编辑并恢复公开环境列表，不回退到本机桥。

## 升级数据库

空数据库可以在首次启动时初始化。已有库需要迁移时，启动会拒绝使用未兼容 schema。先停止写入并完成备份，再执行：

```sh
node dist/cli.js server db status --data-dir /srv/arcadia
node dist/cli.js server db migrate --data-dir /srv/arcadia
```

管理配置和现行 G3 账号共用版本化迁移。旧 PG `arcadia_auth` 先校验结构，再登记基线，保留 serverId/accountId、身份绑定与停用状态。历史公开 players/旧邮箱/战报 SQL 不会自动认领为新账号，也不作为当前 schema 初始化脚本。

`db status` 是只读检查；目标目录或 SQLite 文件不存在时报告 empty，不创建目录、身份或数据库。迁移与离线备份取得独占维护锁，运行中的服务持有 owner 锁时不能升级同一数据目录。在线备份使用下文的工作区快照与数据库快照校验。

## 管理登录与权限

在持有服务器数据目录访问权的宿主终端获取一次性登录码：

```sh
node dist/cli.js server admin login-code --data-dir /srv/arcadia
```

数据目录必须已经初始化。如果尚未启动过服务，先运行 `server db migrate --data-dir /srv/arcadia`。管理登录码命令不会隐式建立或升级数据库；它可在正常服务运行时签发凭据，但不能与独占迁移/离线备份同时修改管理数据。

命令仅在显式调用时输出登录码及到期时间。将登录码输入配套网页的 `/management` 页面；码只能兑换一次，默认 10 分钟到期。它不是邀请链接，不能放 URL、环境分享或常规服务日志。此命令也用于宿主管理恢复，不另建密码注册系统。

管理后台使用独立的全页布局。主导航只在服务端确认当前身份有管理权限时显示“管理后台”；未登录用户从“服务器 → 更多 → 管理员登录”或直接访问 `/management` 进入登录页。本机客户端的服务器卡片直接提供后台入口，使用可信 bridge，无需玩家账户或登录码。

G2 游客服可以在首次用登录码进入后，从“登录与安全”添加 WebAuthn 通行密钥。私钥由用户设备或通行密钥提供方保存，服务器只保存公钥；验证固定站点/RP、一次性挑战、签名、用户验证标志和计数器。通行密钥要求 HTTPS（开发时允许 localhost）；域名变化后需通过宿主恢复入口重新登记。注册只接受经过 Origin、CSRF 和管理会话校验的请求，不能用自动化服务 token 注册。新密钥绑定本服务器，登录按当前管理员名单校验。

网页先恢复管理会话；会话不存在时尝试恢复已记住的设备，再自动验证当前服务器的 G3 账户。G3 账户必须已被关联并授权，普通玩家身份不会升级为管理员。主动退出管理后，当前浏览器标签页中的自动检查（包括刷新页面后）不会立即重新登录该账户；可显式选择账户登录重新进入。

登录时可选择“记住此设备 30 天”，默认不勾选。管理会话仍为短期会话，长期凭证独立存于 HttpOnly Cookie，数据库只存摘要；恢复时原子轮换，旧值不能复用，30 天期限不会滑动延长。每次恢复检查主体、账户状态和现有授权。“登录与安全”可查看、撤销自己的密钥和设备；撤销会使关联会话失效。退出管理会撤销当前设备的长期凭证并清除两个 Cookie。设备凭证不是服务 token，不能直接调用管理接口。

每个服务器维护一份管理员名单。管理员拥有本服全部管理能力，包括环境、内容包、绑定、账户、对局、备份和管理员名单；普通用户没有管理访问权。后台从本服账户中添加或移除管理员，无需分别授予工作区权限。无玩家账户的服务器可创建具名管理员的一次性登录码。最后一位有效管理员不能被移除或停用，管理员变更与审计在同一事务中提交。撤权即时作用于现有会话、服务凭据和未提交任务。

独立管理的服务器使用各自的内容工作区；复用内容通过包或环境导入完成。检测到其他服务器共用同一工作区时，升级要求先拆分，避免跨服扩权。可信桌面入口拥有本机管理权，远程管理员不能获得桌面权限。

所有管理请求使用同一检查：凭据有效、签发给本服务器、主体在当前管理员名单内。没有逐项权限或角色。未绑定本服务器的旧凭据视为未认证。尚无名单的数据库在启动时建立空名单，不从旧授权推导管理员，用宿主登录码重新进入。运行中名单修改使用修订号控制并发，失败全部回滚。`server admin login-code` 保留宿主恢复入口，`--name <名称>` 可签发独立具名管理员登录码。

网页管理会话使用独立的 HttpOnly、Secure Cookie，默认 `SameSite=Lax`。要求同站时可设 `strict`，跨站部署可设 `none`，此时发送 `SameSite=None; Secure; Partitioned`，由浏览器按顶层站点隔离会话。跨站页面的来源仍须获准，写请求仍检查 Origin 与 CSRF。自动化服务凭证另行限权与撤销。远程服务器窗口不能取得本机文件系统或管理 IPC，可信本地页面才可通过私有 bridge 管理本机资源。服务器自带网页固定连接本服。独立网页和桌面主窗口切服后，当前服务器的管理入口指向新服，权限按目标服务器重新确认。

服务凭证的明文 token 仅在签发时展示。重新打开页面可通过 `GET /api/management/v1/credentials` 查询有权管理的服务凭证元数据：独立公开 ID、所属主体、创建/到期时间、服务器；列表不返回 token、存储摘要、bootstrap 或浏览器会话。撤销使用公开 ID，并再次校验本服管理员身份；凭据绑定当前服务器及签发管理员；撤销管理员同时撤销其管理能力。服务凭证拥有本服完整管理权，不提供逐项限权。

独立服务默认由部署入口负责 HTTPS，应用可在代理后使用 HTTP。配置 `MANAGEMENT_TRUSTED_PROXY_IPS` 会默认开启应用内 TLS 检查，`MANAGEMENT_REQUIRE_TLS=true` 或 `false` 可显式指定策略。开启检查时，回环和直接 TLS 可通过；反向代理需设置 HTTPS 的 `PUBLIC_ORIGIN`，并在 `MANAGEMENT_TRUSTED_PROXY_IPS` 列出代理确切 IP，只有来自登记地址且带 `X-Forwarded-Proto: https` 的请求才通过代理检查。地址列表接受单个 IP，管理认证和权限在所有模式下都生效。桌面托管的局域网服务默认保留应用内 TLS 检查。

## 发布、任务与运行

管理入口前缀为 `/api/management/v1`。页面先恢复或验证管理身份，再查询 capabilities，分开处理功能支持、管理员身份和资源限制。管理请求捕获目标身份，切换页面/目标后迟到响应不能更新另一目标。

环境准备和重新加载等任务返回 operationId，可重新查询状态；写入使用 expectedRevision/If-Match 与幂等键。取消、撤权和环境修订变化在提交前重新检查。文件与数据库没有跨介质事务，重启会按材料和持久绑定对账，旧 running 任务不得被当作成功结果。任务结束时若数据库暂时不可写，服务只重试终态写入。连续失败会记录任务编号，并在数据库恢复后继续对账，不重复执行原操作。

### 环境导入与已提交操作恢复

环境导入先在工作区 `staging/` 写完并同步回执，再通过硬链接独占发布到 `imports/<operationId>.json`。这两个目录须位于同一支持硬链接的文件系统。回执记录目标环境、暂存目录名和预期 manifest 修订。数据库事务检查权限并标记操作 `committed` 后，工作区才替换环境 npm 目录。提交边界之后的取消不能把已有持久效果报告成“已撤销”。

若数据库提交已成功、但响应丢失或进程在文件提交前退出，保留 staging 和导入记录。维护清理或经授权的重试读取数据库事实，继续同一个 operation，完成当前环境的目录替换；修复成功后补齐原任务结果并清理记录。确认未提交的导入才可丢弃暂存材料。完成回执重放不覆盖后续环境编辑；与外部编辑冲突时保留材料和可诊断的失败状态，不自动覆盖。桌面 owner 的私有 IPC 同样提供这组恢复操作。

若日志出现 `IMPORT_INTENT_QUARANTINED`，数据库已确认该任务未提交。可按操作编号在工作区 `quarantine/` 查找损坏的原始回执。旧版 Windows 回执只能在原工作区核对暂存路径、操作编号、安装元数据和预期修订后重放。已提交或归属不明的坏回执仍会阻止快照。遇到 `IMPORT_RECONCILIATION_REQUIRED` 时请保留 `imports/` 和 `staging/`，按日志中的操作编号核对数据库任务及环境文件。

工作区取得独占写入权并恢复环境目录后，每次启动最多清理 32 个已过期的 `staging/read-<UUID>` 读取副本，默认保留 24 小时。导出操作在尝试数据库提交后也保留已生成文件，避免“提交成功但响应丢失”留下成功任务却没有可下载产物。文件下载租约与到期回收共同保护当前使用中的材料。

### 绑定与运行

运行环境按“可用环境 / 本服已使用”分栏；添加后移到已使用栏，移除后回到可用栏，环境文档和安装材料仍保留。每台服务器对同一工作区环境最多建立一个绑定，重复或并发添加返回 `ENVIRONMENT_ALREADY_BOUND`。对局执行方式在已有绑定上修改并重新加载，不再通过新增绑定切换。默认绑定不能直接移除；已有对局继续持有原运行时。内置环境由服务器持久化的初始化身份标记，不能删除环境文档或清理其安装文件，即使已不再作为默认环境或已解除绑定。复制出的环境按普通环境管理。

EnvironmentBinding 直接引用 environmentId，不保存 desired/effective 版本指针，也没有 pinned/follow-ready 选择。保存并应用或导入完成后重新加载关联环境；首次绑定自动加载当前安装。`POST /servers/:server/bindings/:binding/reload` 可显式重新读取已安装材料。加载仍检查格式、能力及执行政策，不要求本次内容摘要等于旧准备回执。新房间使用新运行实例，已有房间保留建房时的内容。删除环境检查服务器绑定和运行租约。部署管理的官方或启动 npm 环境在每次启动时按部署输入同步，保留管理员的开放、默认和匹配设置。

排空停止接纳新局，现有对局按生命周期结束。独立服务器的进程启停由 systemd/Docker 等 supervisor 负责；进程退出后网页自身无法重新唤醒它。容量参数见[服务运行](server-runtime.md#对战容量)。

## 私人约战与固定环境

服务器已发布的 `peer` 环境与未发布的个人 Challenge 使用不同引用。建房时固定环境指纹、有效规则与取材信息。客人可以复用本地相同版本、从工坊重建公开材料、从 HTTPS 下载，或从房主获取快照。WebRTC 直传通过房间信令协商连接；显式选择服务器中转时，房主和服务器均按完整 UTF-8 环境文件限制为 8 MiB，服务器逐块转发。房主也可在房间中点“导出已接受的环境”，客人取得文件后点“选择并接受环境文件”（最多 128 MiB）。所有来源都在客户端校验同一个环境指纹。接受后可点“保存本房环境”，之后从建房窗口的“已保存的房间环境”重新开房。信令服不安装房间内容或执行作者代码，个人环境只用于私人房间。

个人约战 v1 的固定描述 ID 涵盖运行身份、玩家宿主材料修订、有效规则、包清单和资源修订。资源修订按公开目录、随运行材料捕获的内容数据和内嵌资源计算。重连时，双方凭这个固定描述核对实际取得的材料。客户端校验描述与实际捕获材料一致，不能靠替换 metadata 或沿用旧 ID 改写环境。创建分享材料只读取调用方明确提供的数据，不隐式抓取官方材料、媒体或运行作者模块。HTTPS 获取由客户端在用户明确导入后执行，受大小、来源与取消约束。

房主和加入者分别校验已准备目录中的队伍、技能学习条件及环境规则，再提交 Ready；玩家宿主在创建对战 Worker 前再次校验双方队伍。建房时锁定个人环境。房主与客人可重新导入同一版本。房间配置或房主变化会推进 `challengeGeneration` 并使旧准备确认失效。此字段标识一次准备用的轮次；个人环境描述中的身份标识精确材料。私人引用只能采用玩家宿主模式。

重连、换房主和同房再战沿用建房时锁定的版本。若原 HTTPS 地址已返回其他版本，须重新提供与房间描述匹配的材料。房主想换玩法时另建房间。见[房间与 P2P 的版本约定](../proposals/environment-rule-composition.md#7-身份更新与兼容)。

内嵌媒体注册为当前导入拥有的 Blob 资源，由正常媒体加载链按需使用；更换环境、连接清理或取消时释放。公开 HTTP(S) 媒体仍按既有按需策略读取，不因导入预下载全部素材。真实 production 配套网页的两个独立浏览器已完成私人环境首局和同房间再战，两局自然结算、UGC 媒体实际解码；完整网络故障与双设备 LAN 矩阵另行验收。

## 在线服务器备份

宿主配置备份回调后，capabilities 返回 `server.backup`。共享管理页提供“创建服务器备份”，调用 `POST /api/management/v1/servers/:id/backup` 并返回异步 operation；成功后用户在任务中手动下载 `GET /api/management/v1/backups/:operationId`。创建、提交和下载均校验本服管理员身份。该入口不授予在线覆盖恢复能力。

一致性采用工作区 owner 内的文件捕获、数据库原子逻辑快照和捕获后复核：先取得带 owner/boot/generation 标识的工作区快照，再导出数据库，最后检查同一 owner 的捕获内容指纹仍然有效。复制材料和桌面 IPC 期间不持有数据库长事务，也不宣称暂停所有业务写入。材料正在变化、owner 更换或快照失效时重新捕获，默认最多三次；持续不稳定则返回 `BACKUP_BUSY`，不交付混合版本归档。

备份产物存于受保护的临时目录，默认上限 512 MiB、有效期 24 小时；操作记录只保存下载元数据，不内嵌账户归档。下载重新验证权限、大小和完整性，下载租约与到期回收协调；数据库提交结果不明时保留产物等待查询或到期处理。会话、bootstrap/服务凭证及活动房间仍按恢复合同排除，已有对局不会被备份或恢复成在线状态。

## 离线备份、恢复与克隆

以下宿主 CLI 命令提供离线创建、检查、恢复和克隆；离线创建取得工作区 owner 锁，要求源服务停止写入。在线创建使用上面的管理 API；恢复/克隆仍由宿主向新目标执行。

```sh
node dist/cli.js server backup create --data-dir /srv/arcadia --file /backups/arcadia.json
node dist/cli.js server backup inspect --file /backups/arcadia.json
node dist/cli.js server backup restore --file /backups/arcadia.json --target /srv/arcadia-restored
node dist/cli.js server backup clone --file /backups/arcadia.json --target /srv/arcadia-new
```

目标目录必须不存在。恢复先校验并暂存内容和引用，再切换目录；原服务器恢复保留服务器/工作区/账号身份，旧运行会话和一次性凭证失效。克隆生成新身份，默认排除账号、授权、历史与凭证。目标数据库按同一存储配置选择；PG 导入要求空目标，不覆盖在线数据。

恢复和克隆将 SQLite 文件与工作区一起发布到目标目录。`SQLITE_PATH` 必须指向 `<target>/server.sqlite`，`ARCADIA_WORKSPACE_ROOT` 或 `--workspace-root` 必须指向 `<target>/workspace`。也可以取消这些覆盖设置，并在启动时沿用目标目录的默认路径。需要外置存储时，先完成恢复，再停服迁移。

原服恢复时，若静态准备生成的内容修订与备份不符，命令会报 `CONTENT_REVISION_MISMATCH` 并停止。核对备份来源和材料后，如确认跨引擎版本迁移会改变修订，可给 `restore` 加 `--allow-content-revision-change`。迁移和克隆的输出会在 `contentRevisionChanges` 中列出发生变化的环境及其新旧修订。

恢复/克隆根据当前宿主的政策重新验证材料，默认只接受预构建 Effect。社区宿主明确允许静态编译作者 Effect 时，可在该备份命令上加 `--allow-third-party-execution`；备份中记录的原执行政策不能自动授予当前宿主编译/执行权。此开关仍不执行作者 npm 安装/构建脚本或模块入口。

服务器备份包含敏感账户与管理数据，应由宿主保护。环境分享只携带内容定义/锁/材料，不带管理员、账号、服务器身份或秘密；可编辑源项目备份另保留未完成草稿。不要把环境包当作服务器备份，也不要把正在写入的 SQLite 主文件单独复制而遗漏 WAL。

## 验证责任

本地合同测试覆盖存储约束、账户一致性、管理权限/任务/发布和工作区引用，CI 已配置相应检查。PG 测试必须提供真实 `TEST_DATABASE_URL`，跳过不算通过。

2026-11-05 后续回归：真实 SQLite/PostgreSQL 服务端 32 文件/327 项、数据库 23 项和编译 CLI 35 项通过。SQLite 写锁与页容量耗尽、PG 活跃后端终止及池恢复的真实注入均验证回滚；完整回归后停止了自有临时 PG。代表性故障通过不替代操作系统磁盘满或断电验收。

代码提交 `57620283` 的 baseline 6/6 与原生安装 CI 4/4 全部通过。macOS arm64/x64 ZIP、Windows NSIS/ZIP、Linux AppImage 共五种组合完成首次安装和同版本替换后的 GUI 编辑、开服、管理环境保存与数据保留；十次启动均正常退出，页面/HTTP 错误为空。Better Auth 固定升级至 1.7.13，生产闭包移除其可选测试依赖；许可证阻塞缩减为内置 npm 的两项，仍不能正式发行。

此前管理备份、私人 Challenge 双客户端和 UGC 环境同步的严格浏览器证据继续保留。各提交与产物的通过范围、HTTPS 浏览器差异以及外部验收待办见[后续验证记录](validation/unified-management-followup-2026-11-05.md)和[先前验证记录](validation/unified-management-2026-11-05.md)。

```sh
pnpm --filter @arcadia-eternity/database test:run
pnpm test:server
pnpm typecheck:server
pnpm exec vitest run bin/__tests__/server-*.test.ts --maxWorkers=1
pnpm --filter @arcadia-eternity/web-ui exec vitest run src/services/__tests__/managementClient.test.ts src/features/management/__tests__ --maxWorkers=1
```

下列交付证据分别记录，不从代码存在或合同测试推定完成：

- #259：Windows/macOS/Linux 正式安装包、SQLite native ABI、升级与桌面 IPC。
- #260/#262：干净宿主、持久卷、TLS、实际管理发布/入房与重启恢复。
- #261：真实 SMTP 投递、GitHub App 回调与账户恢复。
- #258/#266/#268：完整跨机/离线来源、备份故障、版本更新/回滚与回收竞争。
- #224/#264：私人 Challenge 代表性严格复验已通过；完整网络异常、多客户端与真实双设备 LAN 场景继续验收。
- #217/#262：在线一致性备份的实际部署、并发/故障及恢复流程；本地快照合同不替代完整运维验收。
- #233/#234：G4 战绩、积分和录像仍按原 Deferred 边界，不因管理面交付自动完成。

### 环境成员与安装任务

环境的 `packages` / `sources` 保存用户选择的直接依赖；移出直接删除声明，不保留启用状态或已移出列表。当前安装的 `members`，显式列出所有资源包的名称、精确版本、内容身份、直接/自动依赖身份，以及 `dependencies` / `requiredBy`。普通 JavaScript 工具库仍使用 npm 的多版本树；同一个资源包名、内容身份或命名空间不能出现多个安装实例。安装采用严格 peer 约束，建议作者以 `peerDependencies` 声明共享资源包的兼容范围。精确版本可以使用，但所有约束必须同时满足；不能通过强制安装或忽略 peer 约束绕过校验。

环境内的包成员操作统一为两个接口（路径相对于 `/api/management/v1`）：

- `POST /workspaces/:workspace/environments/:id/packages/add`：`{ expectedRevision, name, version?, source? }`。须提供 `version`（版本或版本范围）或 `source: true`（使用宿主来源登记）；二者不能同时提供。缺少声明时返回 `ENVIRONMENT_PACKAGE_DECLARATION_REQUIRED`。显式声明可更新已有包的版本，或在版本声明与来源声明之间切换。
- `POST /workspaces/:workspace/environments/:id/packages/remove`：`{ expectedRevision, name, cascade? }`。默认拒绝移出仍被其他包依赖的包；明确传入 `cascade: true` 才连同依赖它的直接包一起移出。依赖图未解析或与当前组合不匹配时，须先应用当前组合。

两者均要求本服管理员身份，返回应用任务。仅在下载、安装与校验全部成功后更新环境 manifest 和安装内容。这些步骤失败时保留原环境。加入已登记来源不会允许调用者传入任意宿主文件路径。内置默认环境的依赖和规则只读；自定义依赖时先复制环境。旧 `disabled` 字段只在读取旧文档时忽略；工作区改写旧 manifest 前保存迁移备份，新声明不再包含此字段。能力 `workspace.environment-dependencies` 表示 add 必须携带声明、remove 不保留恢复记录。关联服务器加载当前安装，开放和执行权限仍由服务器绑定控制。

CLI 与上述操作对应，通用连接参数仍使用 `--server`、`--token-file`、`--workspace`：

```sh
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE add friends @author/forest --revision "$revision" --version '^2.0.0'
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE add friends @author/local --revision "$revision" --source
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE remove friends @author/nature --revision "$revision" --cascade
```

桌面环境桥对应 `add-package` 与 `remove-package`，额外携带 `environmentId`，共享相同的成员变更规则。旧的 `package-state`／`enabled` 请求和 CLI `enable`／`disable` 命令已移除，不保留别名。桌面安装仅暴露直接安装与安装任务操作；分步安装确认和全局选择写入接口已移除，旧本地选择只用于一次性迁移到具名环境。

应用任务通过既有 operation 接口报告 `resolving`、`acquiring`、`installing`、`verifying`、`capturing`、`preparing` 和 `committing` 等阶段。可计数的步骤显示已完成数和总数。Web 的 UPM Worker 还会报告已读取的字节数。总量未知时只显示当前阶段和活动进度条。服务器任务记录持久化，可查询、取消或重试。桌面资源库安装和本机环境应用有进程内队列、取消、失败重试及清理结束记录，关闭客户端后不恢复该队列。重试仍使用原任务的草稿修订，修改后的草稿须发起新任务。

CLI 使用同一服务器接口与资源授权，服务凭证从文件读取，不放在参数或输出中：

```sh
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE list
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE apply environment.json --revision REVISION --wait
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token --workspace WORKSPACE remove friends @author/nature --revision REVISION --cascade
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token tasks
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token cancel OPERATION
pnpm cli content environment --server http://127.0.0.1:8102 --token-file /path/service-token retry OPERATION
```

`apply` 不带 `--revision` 创建并应用新环境。`installations` 输出当前安装及完整成员表；`add` 要求显式指定版本或来源，`remove` 删除依赖声明。`--wait` 将阶段变化写到 stderr，最终结果 JSON 写到 stdout；退出等待不等于取消服务器任务。`content npm install` 从现有 lockfile 恢复材料，`content npm stage` 在新目录解析新组合，两者均禁止生命周期脚本并检查资源包唯一性。

### 格式边界

工作区格式为 `arcadia.content-workspace/2`，包含内置基础包的环境使用 `arcadia.environment-export/4` 记录其成员关系。其他环境继续使用 `/3`（含归档引用）或 `/2`（携带材料）。导入兼容旧版 `/2` 和 `/3` 分享文件。备份内工作区格式为 `arcadia.workspace-snapshot/2`。不读取旧环境快照，也不迁移旧发布指针。备份快照仍用于恢复，不参与日常环境版本选择。

### 保存并应用

管理界面和 CLI 使用一次应用操作提交完整环境声明与预期修订。`POST /workspaces/:workspace/environments/apply` 返回 `environment.apply` 任务。声明、锁文件和安装内容在校验成功后一起替换。替换前失败或取消，原环境保持不变。创建失败不会留下空草稿。工作区仍提供内部文件编辑与安装原语，界面不再要求先保存、再点击准备。

依赖和发行版预览不提交安装。实际应用时，工作区开始替换目录后拒绝取消。替换成功会在 `.arcadia-prepared.json` 留下任务编号，并将任务标记为 `committed`。若此时服务中断，重启时按编号核对当前安装，保留中断状态和已确认的修订，不重放安装。若环境已保存但运行时加载失败，任务为 `failed` 且 `committed: true`。请查看绑定状态，排除加载错误后重新加载绑定。

宿主为环境选择满足版本声明的基础包，优先复用当前安装和本地已有材料。只包含基础包时直接复制发行材料并校验。与第三方包组合时，npm 使用宿主提供的本地基础包归档。第三方依赖仍遵循下载开关和宿主联网策略。应用关联环境继续检查服务器归属和当前管理员身份，已有对局保留原运行内容。

### 环境发行版与依赖更新

官方环境随宿主发行目录同步。外部 npm、Git 环境跟随原项目的发行版，保持只读。单独更新订阅时可预览包和规则变化。要自行调整依赖，可复制为独立环境。桌面端“仅加入包库”只获取包，保留现有环境和当前选择。

自建环境手动检查依赖，包括基础包。检查按工坊源匹配已安装项目，列出当前版本、声明范围内可更新的版本和范围外的新版。精确版本、Git 提交、本地材料与归档保持固定。选中的版本只用于本次求解，环境仍保存原声明。Web 由 UPM 求解并写回 npm 锁，原生端基于已有 npm 锁准备安装。未选择的直接依赖若被迫改变版本，预览会失败。

- `workspace.dependency-preview` 支持对 `POST /workspaces/:workspace/environments/:id/dependency-update` 先提交 `{ expectedRevision, versions }`，其中 `versions` 按包名指定精确目标版本。确认时向同一路径提交 `{ expectedRevision, token }`。
- `workspace.release-preview` 支持在 `POST /workspaces/:workspace/workshop/install` 的环境更新请求中添加 `releaseUpdate: "preview"`。确认时保留项目、来源、目标版本和修订，将该字段改为 `{ token }`。

两步都返回任务。预览成功时从任务结果读取 `token`、`changes` 和可选的 `rules`。预览材料最多保留 10 分钟，原生工作区每个环境只保留最近一次预览，合计最多 8 份。确认时复核原环境和准备好的材料，成功后才替换安装并刷新服务器绑定。预览过期、进程重启或环境变化后需要重新预览。

# 桌面本机对战宿主基础

Electron 主进程提供独立本机对战子进程管理，并作为客户端内容工作区的唯一写入 owner。Renderer 保持 `contextIsolation` 和 `nodeIntegration: false`；服务端权威对战读取公开内容，个人/peer 对战的作者代码由受限 Worker 执行，不能在 Renderer 主线程或特权 IPC 中求值。持久环境绑定、网络设置和远程权限见[统一管理](unified-management.md)。

`/creation` 是独立的“创作工坊”页，可管理创作包源项目和本地已安装的包；`/environments` 管理依赖、配置、准备和导出；队伍缺失内容的保留策略及边界见[内容包与环境管理](content-management.md)。

`/workshop` 是“创意工坊”页，从官方或用户添加的第三方索引安装内容包和环境。版本列表实时读取项目声明的 Git 仓库或 npm 包；Git 来源需要本机安装 Git。安装要求目标索引是最新的，并核对根包及依赖图中已收录项目的来源。之后每次保存并应用环境，都会拒绝任一已添加索引撤销的版本；联网失败时用缓存，没有缓存就放行。撤销不影响已准备好的环境：它仍可选为本地使用并开始对战，工坊页只提示该版本已撤销。分发协议见[创意工坊分发](workshop-distribution.md)。

普通开服从原首页“在本机开服”或一级导航“服务器”进入。首页按钮直接启动，首次使用默认局域网配置。也可以先在服务器页设置名称、连接范围和端口，再启动。本机游玩与开服共用同一份只读默认环境。首次开服默认开放匹配，服主可在环境详情中关闭。旧版首次开服时自动关闭、且从未调整过的默认环境会在重启后开放匹配。随本机服公开的已就绪自定义环境也可用于建房和匹配。启动后客户端自动连接本机大厅，并显示邀请地址。项目目录登记保留在“项目与开发工具”。完整交互与接口职责见[服务器交互与接口](server-ux.md)。

桌面桥的写入入口为 `localServer(request)`：

- `status` 只读取状态；`start` 首次接收开服配置，之后不传配置即沿用已保存服务器。
- `stop` 先停止接纳新局并等待现有对局结束；明确确认后才使用 `force`。`restart` 排空后重新启动；强制停止会取消正在等待的重启。
- `recover` 以仅本机模式打开已配置服务器，便于修复网络设置；`getLocalBattleStatus()` 保留为连接授权使用的只读状态接口。

这些 IPC 只允许当前受信任窗口的主 frame 调用。Renderer 不能指定命令、执行文件或任意项目路径；目录来自系统对话框登记后的句柄。首次开服的连接范围由表单明确选择；可信管理页通过同一 settings 合同保存监听、publicOrigin、CORS 与容量，待重启字段明确显示。父进程从私有就绪通道核对稳定 serverId 和实际监听端口，网络地址不被当作连通性保证。子进程通过 owner 借用既有内容与租约，不创建另一份包库；安装准备与实际 Effect 执行分别受策略约束。退出客户端会停止托管服务。

开发模式的服务入口为仓库根目录的 `dist/cli.js`，需先构建 CLI 及其依赖，并通过 `pnpm build:web-distribution` 准备 `dist/web`，并由开发机提供可运行的 npm。Windows 开发环境使用 Node 安装目录旁的 `node_modules/npm/bin/npm-cli.js`，不能假定 `npm.cmd` 可由 `execFile('npm')` 直接运行。

桌面运行时由 `scripts/stage-desktop-runtime.mjs` 准备，包括 CLI 的全部构建分块、服务器生产依赖、官方 Base、独立的 `web/` 配套网页和 `packages/web-ui` 中锁定的 npm。安装后的宿主使用应用自带的 Electron Node 运行 `resources/arcadia-server/runtime/npm/bin/npm-cli.js`，不依赖用户 PATH 中的 Node 或 npm。npm 包来源与完整性、Electron 版本和内嵌 Node 版本记录在运行时清单；许可证文本和待核对项记录在 `licenses/notice.json`。构建时需先安装锁文件中的依赖并构建工作区，再从仓库根目录执行：

```sh
node scripts/stage-desktop-runtime.mjs --output packages/web-ui/dist/arcadia-server
```

默认离线使用已缓存依赖；需要获取缺失依赖时可显式加 `--online`。输出目录必须不存在，脚本不会覆盖已有目录。发生错误时检查输出目录；若存在未完成的目录，应手动移除或选用新目录，清单在所有文件完成后才写入。staging 已加入跨平台路径/调用处理；实际四平台执行由非发布 CI 验证，不能把模拟 Windows 路径测试当作 Windows 安装验收。

正式包和预览包在打包前用 Rolldown 从 Electron 主进程和子进程入口构建模块。相对路径和项目别名导入的代码会随入口打进产物，preload 脚本和图标按路径复制。Windows ZIP 与 NSIS 使用同一份打包应用。发行流程按平台并行打包和上传。手动运行 [Desktop runtime validation](../../.github/workflows/desktop-runtime-validation.yml) 可验收预览包的首次安装、同版本替换和数据保留。

在目标系统上，可用以下命令从本机可信的正式版 DMG、Windows ZIP 或 Linux AppImage 验证启动。脚本使用临时目录和独立档案，等待本地页面、工坊注册表和内置内容就绪并检查正常退出。在新的证据目录中查看 `startup.json` 内的安装包 SHA-256、应用版本、精灵与技能数量和退出码。

```sh
node scripts/verify-desktop-installation.mjs --startup "<安装包路径>" "<证据目录>"
```

Electron Builder 会在打包前检查 staging 清单，并在打包后重新核对复制结果；运行 `pnpm --filter @arcadia-eternity/web-ui build:desktop` 会先构建、准备运行时再打包，且不会自动发布。构建和发布默认收集原始许可证文本，将缺失或声明不一致记录为提示，不以此阻止发布；运行入口、依赖、路径边界、清单一致性和 native ABI 检查仍会失败退出。仓库与各自有包统一采用 MIT 许可证，版权署名为 Arcadia Eternity contributors；桌面打包会收录根目录的完整 MIT 文本，并用于声明一致且未携带独立许可证文本的自有包。

`node scripts/verify-desktop-pack.mjs` 校验运行时并输出许可清单提示；发布工作流和 `electron:pack:publish` 使用此默认模式。需要严格核对许可资料时，显式加 `--require-complete-notices`，staging 脚本也支持这个选项。旧的 `--allow-incomplete-notices` 仍可使用，与默认行为一致。运行时清单中的旧字段 `releaseReady` 仅记录严格许可资料检查是否完整，不再作为默认发布开关。

当前许可清单保留 `@npmcli/agent@5.0.2` 缺少适用原文、`@npmcli/redact@5.0.0` 声明与文本不一致两项提示。四平台真实安装与同版本替换已通过；按用户确定的范围，Developer ID 签名和公证暂缓，历史版本升级不作为本轮验收要求。具体提交和结果见[后续验证记录](validation/unified-management-followup-2026-11-05.md)。

macOS 仅发布 `.dmg`，首次安装和手动升级均使用此格式。Apple Silicon 下载 `Arcadia-Eternity-<version>-mac-arm64.dmg`，Intel 下载 `Arcadia-Eternity-<version>-mac-x64.dmg`。打开磁盘映像后，将应用拖到“应用程序”文件夹。手动升级可从客户端“版本信息”打开下载页，安装前退出客户端，再用新版替换原应用。macOS 构建使用 ad-hoc 签名封装应用。安装验收会分别检查只读 DMG 内的 `.app` 和安装副本的签名、应用标识与主程序，核对两份签名的 CDHash 后再启动。ad-hoc 签名只能检查应用完整性，无法证明发行者身份。Developer ID 签名和 Apple 公证仍待配置。

本机功能验证可以使用独立预览构建：

```sh
pnpm --filter @arcadia-eternity/web-ui build:desktop:preview
```

此命令生成名称为 `Arcadia Eternity Preview` 的未发布应用目录，输出到 `packages/web-ui/release-preview/`；它允许许可证清单待补，但仍在打包前后校验运行时摘要及实际复制的资源。清单保留待核对项和真实的 `releaseReady` 值。预览命令不会推送或发布。

当前 Renderer 的启动、状态和连接界面需与桌面桥一同使用；完整安装版离线资源与跨服场景按 #258/#259 的对应证据验收。`local-battle-host.test.ts` 使用真实本机回环端口及模拟 CLI，检查启动、错误、身份、退出和父进程异常；设置 `ARCADIA_DESKTOP_REAL_HOST=1` 后，`local-battle-real.test.ts` 验证项目离线安装、校验、导出及重新安装，`desktop-managed-host-real.test.ts` 验证本机服务器复用并发布客户端已就绪的环境。真实安装包的首次运行、同版本替换与数据保留证据另见后续验证记录。

### Remote play permission boundary (#251)

The server list switches play servers in the main window, retaining the local profile and Expedition progress. The desktop controller also supports a separate play window. Replacing that window closes the previous session and clears its storage and connections.

Selecting “管理员登录” under “更多” opens an independent, nonpersistent window with automatic game connection disabled. The host supplies the selected HTTP(S) origin and window purpose on every load. The management window only admits the management console, server environments and account login. “返回主窗口” closes it and focuses the main window. For a completed server backup or environment export, copy the displayed management address into a browser and sign in again before the file expires. A headless server needs a separately deployed web client connected to the same server.

Every `desktop:*` IPC handler, including legacy workspace, download and updater handlers, requires the registered manager WebContents and its current main frame. Remote main frames and nested frames cannot invoke those handlers. Windows deny popups, external navigation and webviews; remote sessions deny permissions and downloads and keep web security enabled. The legacy loopback workspace HTTP endpoint requires a random main-process token injected only into manager requests. It is not available to remote windows, ordinary webpages or arbitrary local HTTP clients. The legacy pet download operation accepts only its built-in resource URL.

`node --test packages/web-ui/electron/remote-play.test.ts` covers URL validation, session lifecycle and handler registration. `ARCADIA_DESKTOP_GUI_TEST=1 node --test packages/web-ui/electron/test/remote-permissions-electron.test.ts` exercises the real Electron main process and preloads with a minimal bundled-UI fixture: remote bridge surface, all manager-handler denials using real main/child frame identities, and storage disposal after switching. It does not establish full gameplay, release packaging, Windows/Linux or malicious SWF acceptance; those need their separate integration evidence.

The bundled desktop renderer uses the fixed secure origin `arcadia-client://app`; the per-session protocol serves only files inside the bundled client directory and never fetches server URLs. Remote servers must allow that exact desktop origin through their CORS configuration. Development uses the configured local development origin. `ARCADIA_DESKTOP_BUNDLED_RENDERER_TEST=1` runs the permission smoke through the actual bundled protocol path with a temporary minimal UI fixture, including a real cross-origin request carrying the desktop origin. This validates the packaged renderer path, not an installed/signed release artifact.

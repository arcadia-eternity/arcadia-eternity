# 远征 Toy 发行

工作流启用时，`Expedition Toy Preview` 在 `main` 和 `codex/expedition-release` 推送后构建预览。发布清单变化时，Release Please 仅在预览和提审工作流都启用时按标签请求一次预览并开启 `auto_submit`。上传成功后自动将本次构建的 ZIP、封面和图标提交审核。普通推送和默认的手动预览仅上传预览。客户端与基础包一起发布时使用客户端标签，单独发基础包时使用基础包标签。重试 npm 发布不会请求预览。

## 验证、预览与提审

| 操作                   | 执行内容                                                  | 对外影响                                                                    |
| ---------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm test:toy`        | 用本地 Chromium 检查播放器、外链、打包及工作流条件        | 装好依赖和浏览器后可断网运行                                                |
| 手动勾选 `verify_only` | 在所选分支构建 ZIP，验证 CDN、缓存、手机布局和 Toy Doctor | 只写验证摘要，跳过产物上传、B 站预览与提审，即使误勾 `auto_submit` 也不提交 |
| 普通预览               | 验证后保存产物并上传 B 站                                 | 生成实机预览链接                                                            |
| 发行标签自动提审       | 使用已验证和上传的同一份 ZIP、封面与图标                  | 提交审核，最终状态以 B 站回执为准                                           |

在工作流更新到主线后，可在含有新版工作流的分支运行 `gh workflow run expedition-toy.yml --ref <分支名> -F verify_only=true`。验证摘要记录分发模式、ZIP 字节数、50 MB 限额余量、SHA-256 和检查结果。只验证的运行没有上传记录，不能用于补提。

## 配置

- 将两个发布工作流合并到默认分支后才能通过 Actions 手动触发。在 GitHub Environment `expedition-toy` 的部署分支规则中单独允许 `codex/expedition-release`。默认分支启用预览后，再单独允许 `main`。
- 在该环境保存变量 `TOY_ID` 和密钥 `TOY_SESSION_TOKEN`。只有上传和提审任务使用该环境，两者都不检出源码。构建和回归环节拿不到部署凭据。
- 新预览地址以明文写入 Actions 日志和运行摘要，所有能查看运行记录的人都能看到链接。

## 投稿图片

预览和提审均使用 `artwork/expedition-toy/cover.png`（1200 × 900）和 `artwork/expedition-toy/icon.png`（500 × 500，最多 512 KB）。图片与游戏 ZIP 一同保存在预览产物中，独立传给 Toy CLI。更换图片或使用缺少图片的旧产物时，请重新生成预览。

## 媒体分发

普通推送、发版和手动预览默认使用全 CDN 模式。SDK、Ruffle 和仅存在于包内的资源仍随 ZIP 分发。「环境全量预载」统一显示来自 `seer2-pet-resource.yuuinih.com` 和 `seer2-resource.yuuinih.com` 的图片、音效和 SWF 进度。音乐按需加载。浏览器验证在首次开战后拦截 CDN 请求，检查刷新后动画能否从缓存恢复。

无标签的手动预览可取消 `full_cdn` 测试混合包，图片与音效随包分发，动画单独预载。再取消 `cdn_animations` 可测试静态离线包。带标签的发行按对应标签代码构建。

## 背景音乐

全 CDN 和混合版按需读取 `seer2-resource.yuuinih.com` 上的原始 MP3。BGM_1002 至 BGM_1005 复用基础包的 `music/battle/` 原文件。发布其他新曲或替换音频时，先将原文件放入 `arcadia-eternity/seer2-resource` 的 `music/expedition/<文件 SHA-256>/<文件名>`，确认线上文件摘要与本地一致后再发布 Toy。保留旧摘要目录供已发布版本使用。按钮音效随 ZIP 分发。

## 本地复核

使用 Node 24 和 Playwright Chromium。已安装 Chromium 时可将 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指向可执行文件。混合与静态离线构建还需要 `cwebp` 和支持 libopus 的 `ffmpeg`。

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @arcadia-eternity/web-ui exec playwright install --only-shell chromium
pnpm test:toy

# 完整验证需要能访问官方 SDK 和 CDN
export TOY_FULL_CDN=1 TOY_CDN_ANIMATIONS=1
pnpm build:expedition:toy-offline
pnpm --filter @arcadia-eternity/web-ui verify:toy-offline
```

离线版生成 `packages/web-ui/expedition-toy-offline.zip`，CI 复制为 `expedition-toy.zip` 后用官方 Toy Doctor 检查。使用 `pnpm build:expedition:toy` 可单独构建网络版。基础包跟随检出版本，附加包取自带完整性摘要的发行清单。

外层 ZIP 固定文件顺序和时间戳。相同输入目录可重复打出相同摘要，编码器或构建产物变化仍可能改变摘要。提审使用对应预览的原始产物。正式宿主与多设备体验仍需单独验证。

## 播放器升级

7.22.1 是移除播放器外链后通过审核的版本。浏览器验证允许读取 CDN 媒体，禁止把 CDN 地址用作跳转、弹窗或外部脚本。检查覆盖赞助弹窗、战斗、手机布局和播放器的开放 Shadow DOM，包含隐藏链接与报错页。背景音乐请求在自动化测试中被拦截，声音表现和宿主缓存仍需实机验证。

1. 升级 Ruffle 时，先检查原始入口的菜单、硬件加速帮助、报错与反馈路径。同步检查两个核心和 WASM 文件名、加载逻辑及许可证。
2. 在 `packages/web-ui/scripts/ruffle-runtime.ts` 更新原始入口摘要和 Toy 专用补丁。对照上次通过审核的版本检查生成入口的差异，再更新 `toy-browser-checks.test.mjs` 中的输出摘要。不要只替换摘要来消除报错。
3. 运行本地测试和 `verify_only`，确认两套播放器文件完整、错误详情可看、站外入口已移除。生成普通预览后实机复核再发行。

## 预览和提审

1. 在运行摘要中打开预览，或运行 `bash scripts/toy-preview.sh <运行 ID>`。也可传入分支或发版标签。读取历史加密日志仍需本地私钥 `~/.toy/expedition/preview-key.pem`。
2. 复核预览、构建提交、ZIP 和两张图片的摘要。Actions 产物保留 14 天。产物过期时重新预览。
3. 手动运行 `Expedition Toy · 提交审核` 时，可指定预览运行 ID 或主线发版标签，两者留空则选择当前提交。只有整次运行成功且有成功上传记录的预览可供选择。提审核对仓库、分支、来源提交、标签和 SHA-256。普通分支若在审批期间前移，须重新预览。

### 自动提审失败或状态不明

先核对 Toy 后台审核记录。已有提交或无法确认时停止操作，禁止用 rerun 重复提审。自动提审失败会使整次预览运行失败，即使上传成功，也无法用该运行 ID 或标签选回这份产物。

确认需要补提后，按以下步骤操作。

1. 在 `main` 手动新建 `Expedition Toy Preview`，`release_tag` 填原发版标签，关闭 `auto_submit`。
2. 等整次运行成功，核对新预览、标签对应的构建提交、ZIP 和两张图片的 SHA-256。
3. 在 `main` 手动运行 `Expedition Toy · 提交审核`，只填写新预览的 `preview_run_id`，`release_tag` 留空，避免选中同一标签的其他预览。

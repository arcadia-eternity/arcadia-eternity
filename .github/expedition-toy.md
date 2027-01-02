# 远征 Toy 发行

工作流启用时，`Expedition Toy Preview` 在 `main` 和 `codex/expedition-release` 推送后构建预览。发布清单变化时，Release Please 仅在预览和提审工作流都启用时按标签请求一次预览并开启 `auto_submit`。上传成功后自动将本次构建的 ZIP、封面和图标提交审核。普通推送和默认的手动预览仅上传预览。客户端与基础包一起发布时使用客户端标签，单独发基础包时使用基础包标签。重试 npm 发布不会请求预览。

## 配置

- 将两个发布工作流合并到默认分支后才能通过 Actions 手动触发。在 GitHub Environment `expedition-toy` 的部署分支规则中单独允许 `codex/expedition-release`。默认分支启用预览后，再单独允许 `main`。
- 在该环境保存变量 `TOY_ID` 和密钥 `TOY_SESSION_TOKEN`。只有上传和提审任务使用该环境，两者都不检出源码。构建和回归环节拿不到部署凭据。
- 新预览地址以明文写入 Actions 日志和运行摘要，所有能查看运行记录的人都能看到链接。

## 投稿图片

预览和提审均使用 `artwork/expedition-toy/cover.png`（1200 × 900）和 `artwork/expedition-toy/icon.png`（500 × 500，最多 512 KB）。图片与游戏 ZIP 一同保存在预览产物中，独立传给 Toy CLI。更换图片或使用缺少图片的旧产物时，请重新生成预览。

## CDN 动画预览

在已获部署授权的 `codex/expedition-product` 分支手动运行预览时，保留默认勾选的 `cdn_animations`，留空 `release_tag` 并关闭 `auto_submit`。普通推送、发版和自动提审仍用静态包。本地复核时，在下方构建与验证命令前先执行 `export TOY_CDN_ANIMATIONS=1`。

预览包内置 SDK、Ruffle、图片与音效。为满足 50 MB 上限，动画预览版按需加载 CDN 背景音乐。离线资源包完成后，「SWF 动画预载」会在后台从 `seer2-pet-resource.yuuinih.com` 和 `seer2-resource.yuuinih.com` 读取清单中的 SWF，校验摘要后在页面内播放。浏览器验证先拦截动画请求，检查静态图和出招，再联网续战检查双方播放器。Toy 真机仍需确认宿主允许 CDN 请求、跨域读取及 WebAssembly 播放。

勾选 `full_cdn` 可单独测试全 CDN 预览（本地设置 `TOY_FULL_CDN=1`）。此项优先于 `cdn_animations`，使用「环境全量预载」统一显示 CDN 图片、音效和 SWF 进度。音乐按需加载。SDK、播放器和仅存在于包内的资源仍随 ZIP 分发。浏览器验证首次开战后拦截 CDN 请求，检查刷新后动画能否从缓存恢复。

## 背景音乐

CI 当前按 `TOY_OFFLINE=1` 将音乐和音效随 ZIP 分发。网络版按需读取 `seer2-resource.yuuinih.com` 上的原始 MP3。BGM_1002 至 BGM_1005 复用基础包的 `music/battle/` 原文件。发布其他新曲或替换音频时，先将原文件放入 `arcadia-eternity/seer2-resource` 的 `music/expedition/<文件 SHA-256>/<文件名>`，确认线上文件摘要与本地一致后再发布 Toy。保留旧摘要目录供已发布版本使用。按钮音效随 ZIP 分发。

## 本地复核

在干净工作区使用 Node 24。离线构建需要 `cwebp` 和支持 libopus 的 `ffmpeg`，浏览器验证需要 Playwright Chromium。

```bash
pnpm install --frozen-lockfile --ignore-scripts
node --test scripts/resolve-toy-preview.test.mjs packages/web-ui/scripts/package-toy.test.mjs
pnpm build:expedition:toy-offline
pnpm --filter @arcadia-eternity/web-ui verify:toy-offline
```

离线版生成 `packages/web-ui/expedition-toy-offline.zip`，CI 复制为 `expedition-toy.zip` 后用官方 Toy Doctor 检查。使用 `pnpm build:expedition:toy` 可单独构建网络版。基础包跟随检出版本，附加包取自带完整性摘要的发行清单。

外层 ZIP 固定文件顺序和时间戳。相同输入目录可重复打出相同摘要，编码器或构建产物变化仍可能改变摘要。提审使用对应预览的原始产物。正式宿主与多设备体验仍需单独验证。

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

# 远征 Toy 发行

`Expedition Toy Preview` 在 `main` 和 `codex/expedition-release` 推送后构建预览。发布清单变化时由 Release Please 按标签请求一次预览并开启 `auto_submit`。上传成功后自动将本次构建的 ZIP、封面和图标提交审核。普通推送和默认的手动预览仅上传预览。客户端与基础包一起发布时使用客户端标签，单独发基础包时使用基础包标签。重试 npm 发布不会请求预览。

## 配置

- 将两个发布工作流合并到默认分支后才能通过 Actions 手动触发。在 GitHub Environment `expedition-toy` 的部署分支规则中单独允许 `codex/expedition-release`。默认分支启用预览后，再单独允许 `main`。
- 在该环境保存变量 `TOY_ID` 和密钥 `TOY_SESSION_TOKEN`。只有上传和提审任务使用该环境，两者都不检出源码。构建和回归环节拿不到部署凭据。
- 新预览地址以明文写入 Actions 日志和运行摘要，所有能查看运行记录的人都能看到链接。

## 投稿图片

预览和提审均使用 `artwork/expedition-toy/cover.png`（1200 × 900）和 `artwork/expedition-toy/icon.png`（500 × 500，最多 512 KB）。图片与游戏 ZIP 一同保存在预览产物中，独立传给 Toy CLI。更换图片或使用缺少图片的旧产物时，请重新生成预览。

## 背景音乐

Toy 按需读取 `seer2-resource.yuuinih.com` 上的原始 MP3。BGM_1002 至 BGM_1005 复用基础包的 `music/battle/` 原文件。发布其他新曲或替换音频时，先将原文件放入 `arcadia-eternity/seer2-resource` 的 `music/expedition/<文件 SHA-256>/<文件名>`，确认线上文件摘要与本地一致后再发布 Toy。保留旧摘要目录供已发布版本使用。按钮音效随 ZIP 分发。

## 本地复核

在干净工作区使用 Node 24，依次运行

```bash
pnpm install --frozen-lockfile --ignore-scripts
node --test scripts/resolve-toy-preview.test.mjs
pnpm build:expedition:toy
```

`packages/web-ui/expedition-toy.zip` 的基础包跟随检出版本，附加包取自带完整性摘要的发行清单。CI 使用官方 Toy Doctor 检查生成的 ZIP。完整浏览器场景、60 战和 Electron 恢复可按需运行，正式宿主与多设备体验仍需单独验证。

## 预览和提审

1. 在运行摘要中打开预览，或运行 `bash scripts/toy-preview.sh <运行 ID>`。也可传入分支或发版标签。读取历史加密日志仍需本地私钥 `~/.toy/expedition/preview-key.pem`。
2. 复核预览、构建提交、ZIP 和两张图片的摘要。Actions 产物保留 14 天。产物过期时重新预览。
3. 自动提审失败或状态不明时，先核对 Toy 后台记录。确认需要补提时，手动运行 `Expedition Toy · 提交审核`。可指定预览运行 ID 或主线发版标签，两者留空则选择当前提交。提审仅使用成功上传步骤对应的 ZIP 和两张图片，核对仓库、分支、来源提交、标签和 SHA-256。普通分支若在审批期间前移，须重新预览。禁止用 rerun 重复提审。

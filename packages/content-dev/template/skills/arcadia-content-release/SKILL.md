---
name: arcadia-content-release
description: 验证并发行 Arcadia Eternity 内容包或独立环境。适用于本地归档检查、Git 发行、可选的 GitHub Release 附件和 npm 发布。
---

# 发布内容包或环境

先看当前源项目的 `package.json` 和实际发行工作流。下文的文件名和输入对应 SDK 模板。仓库有自己的发行流程时，以该仓库为准。用户只要求准备或检查发行包时，完成本地检查后即可交付归档。

## 验证要发行的版本

1. 核对包名、版本、许可证和 `LICENSE` 文件。版本或依赖有改动时，同步 `package-lock.json`。保留源项目的 `private: true`，模板会生成用于分发的清单。有工作台草稿时，确认本次要发行的修改已经保存到磁盘。独立环境发行前应把 `file:candidates/*.tgz` 替换为可分发的 npm、Git 或 HTTPS 归档依赖。
2. MCP 提供 `release_check` 时，启动任务并用 `job_get` 等到完成。已有检查可以从 `job_list` 查找。使用 `kind=release`、`state=succeeded` 且 `stale=false` 的结果，记录 `result.filename` 和 `result.integrity`。也可在工作台选择「检查并生成发行包」，或用项目已安装且支持此命令的 SDK 执行 `arcadia-content workspace . release --execute`。
3. 检查失败时查看任务诊断或 `job_output`。包的场景测试使用预构建归档。独立环境验证归档与其依赖的安装和准备，规则和准入另用试玩队伍验证。源码改变后重新检查，再使用新的归档和 SHA-512 摘要。需要封面或收录时，读项目内的 `skills/arcadia-content-authoring/references/workshop.md` 或 `author_reference` 的 `workshop` 主题。

## 从 GitHub 手动发布

在 Actions 的发行工作流选择源码分支，点击「Run workflow」。将源码提交和归档摘要留空时，工作流会沿用尚未发布的版本；版本已发布时，它会将 patch 版本号和锁文件提交回源码分支。后续检查和发行使用该提交。验证失败后可修复源码并重新运行，尚未发布的版本号会继续使用。

## 从已验证的提交发布

使用本机 Git 和助手自己已授权的 `gh` 或 GitHub 连接操作目标仓库。核对版本、远端、源码提交和分发目标。将已验证的源码提交推送到目标仓库的源码分支。确认 `v<package.json 版本>` 尚未占用。版本已发行时提高版本并重新检查，保留已有标签。源码分支保持无版本标签，工作流会在发行提交上创建标签。

两种模板均使用 `.github/workflows/release-pack.yml`，且工作流需已存在于默认分支。从已验证并推送的源码分支启动，将完整源码提交和本地归档的 `sha512-…` 值分别传给 `source_commit` 和 `expected_integrity`。桌面的「发布新版本」传入相同的校验信息。用 CLI 时，填写确认过的仓库、分支、提交和摘要。

```sh
gh workflow run release-pack.yml --repo "$repo" --ref "$source_branch" \
  -f source_commit="$source_commit" -f expected_integrity="$integrity" \
  -f publish_github_release=false -f publish_npm=false
```

默认只提交归档到 `release` 分支并打 `v<版本>` 标签。需要 `.tgz` 下载附件时启用 `publish_github_release`。需要公开 npm 发布时启用 `publish_npm`，并核对包名、`repository.url`、目标仓库和 npm Trusted Publishing 配置。

也可从已验证的源码提交进行本地 Git 发行。先选定远端，用 `git remote get-url --push --all "$remote"` 列出所有推送目标。逐一核对，每个地址都必须指向用户授权的仓库。任何地址未经授权或无法确认时，停止发行推送。只有用户授权推送发行分支和标签时，才使用以下命令。仅需本地归档时，完成上面的发行检查即可。

```sh
arcadia-content release git "$archive" --remote "$remote" --push
```

本地 Git 发行和工作流是同一版本的两条发行路径。选择其中一条。

跟踪本次运行。确认远端版本标签指向归档提交，并核对其 `Source-Commit`。若选择了附件或 npm，分别核对 Release 的 `.tgz` 和 Registry 的版本及完整性。遇到中断或部分成功时，先查询已有运行、标签和已完成的分发目标，再决定如何补齐。

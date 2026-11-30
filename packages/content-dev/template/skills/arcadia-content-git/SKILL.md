---
name: arcadia-content-git
description: 在 Arcadia Eternity 内容包或独立环境源项目检查、提交或推送创作修改，区分工作台草稿、已保存源码和本机配置。
---

# 提交与同步创作项目

先从 `workspace_describe` 或当前项目的 `package.json` 确认目录。用 `git rev-parse --show-toplevel` 核对仓库。如果项目位于更大的仓库中，将本次操作限定在用户指定的项目和文件。已安装的只读包应回到对应源项目提交。仅检查时，可用 MCP `git_status`、`git_diff`（`staged: true` 查看已暂存差异）；这些工具只读。以会话的工具列表为准，已发布包会话不提供 Git 工具。

工作台打开时，用 `workspace_context` 检查与本次提交有关的草稿和冲突。Git 读取磁盘上的文件。若用户要提交的修改仍在表单里，请先让用户在工作台保存，再重新查看差异。其他对象有草稿时，可以继续处理本次已保存的文件。

检查工作区和已暂存的差异，保留用户已暂存的其他工作。模板中的 `data/`、`src/`、`locales/`、`assets/` 和测试都是源码；独立环境的声明和队伍在 `package.json` 和 `debug/teams/`。两种项目都提交相关锁文件和根目录原始封面。`dist/`、`.arcadia/`、`release-output/` 和生成的 `.tgz` 是本地产物。检查客户端配置里的项目绝对路径和本机启动参数，避免把仅供本机使用的连接配置一并提交。

按用户要求用本机 Git 提交或推送。涉及 GitHub 时使用助手自己已授权的 `gh` 或 GitHub 连接，并核对目标仓库及分支。只要求提交时，给出本地提交号即可。要求推送时，再报告远端结果。用户要求分发时，读取[发布内容包或环境](../arcadia-content-release/SKILL.md)或 `author_reference` 的 `release` 主题。日常同步推送源码分支，版本标签由发行流程创建。

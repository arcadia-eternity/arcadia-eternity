# 官服

GitHub Actions 自动部署，[Grafana](../../docs/guides/observability.md) 每 30 秒接收指标。

```sh
cd /opt/battle  # root
docker compose ps
docker compose logs -f --tail 100
docker compose up -d --wait  # 修改 runtime.env 后应用
```

[运行配置](runtime.env.example) 放在 `runtime.env`，`.env` 固定镜像摘要，`state/` 存放数据，`backup/` 保存本机备份。重启会结束所有房间。

## 更新主机部署脚本

首次切换到新工作流、以及此后 [deploy](deploy) 文件内容变化时，管理员需要更新主机副本。自动部署和手动回退都使用**本次工作流提交**的脚本摘要，镜像源码提交可以不同。受限 SSH 命令只接收镜像摘要、镜像源码提交和脚本 SHA-256 三个字段。旧脚本会拒绝第三个字段，新脚本在操作 Docker 前核对自身摘要。工作流还要求 SSH 正常退出并收到本次部署回执，再检查公网健康。

在可信检出中按运行日志中的完整 `GITHUB_SHA` 审阅 `ops/production/deploy` 和 [install-deploy](install-deploy)。从审阅的提交提取原始文件，核对 `sha256sum deploy` 与日志中的 `Required ops/production/deploy SHA-256` 一致。通过独立的主机管理通道将这两个文件放入仅管理员可写的目录，保留原有 SSH 强制命令和授权。不要授予部署密钥安装脚本或运行任意命令的权限。

确认没有旧版部署在等待执行。以主机脚本的所有者在上述目录中运行，目标应为现有强制命令实际调用的文件，所在目录也须由管理员独占写权限。

```bash
read -r -p '主机现有 deploy 文件的绝对路径：' target
read -r -p '已核对的脚本 SHA-256：' expected
sha256sum "$target"  # 记录原摘要
bash ./install-deploy "$target" "$expected" < ./deploy
sha256sum "$target"
```

工具与部署、备份共用锁，遇忙退出。核对输入摘要、脚本类型和 Bash 语法后，保留原件和权限，在同一文件系统内原子替换。重复安装相同文件不会再备份。安装不操作容器或数据库。

保留输出的 `Previous helper` 路径。如需恢复主机脚本，以上述命令改用原摘要和备份文件作输入，同时匹配对应版本的工作流。旧的两字段脚本无法用于新工作流。

## 重试与回退

切换中断时，按原摘要和提交重试部署。健康容器已使用该镜像时，脚本只重新写入 `.env`。若写入仍失败，先核对 `docker inspect -f '{{.Config.Image}}' battle` 与 `.env` 中的摘要，恢复目录写入权限并重试，再运行 `docker compose up`。

需要回退时，在 `main` 手动运行 [Deploy Production Server](../../.github/workflows/deploy-production.yml)，填写原镜像摘要和镜像记录的完整源码提交。手动部署不改镜像标签，也不会还原数据库。

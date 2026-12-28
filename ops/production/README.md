# 官服

GitHub Actions 自动部署，[Grafana](../../docs/guides/observability.md) 每 30 秒接收指标。

```sh
cd /opt/battle  # root
docker compose ps
docker compose logs -f --tail 100
docker compose up -d --wait  # 修改 runtime.env 后应用
```

[运行配置](runtime.env.example) 放在 `runtime.env`，`.env` 固定镜像摘要，`state/` 存放数据，`backup/` 保存本机备份。重启会结束所有房间。

切换中断时，按原摘要和提交重试部署。健康容器已使用该镜像时，脚本只重新写入 `.env`。若写入仍失败，先核对 `docker inspect -f '{{.Config.Image}}' battle` 与 `.env` 中的摘要，恢复目录写入权限并重试，再运行 `docker compose up`。

需要回退时，在 `main` 手动运行 [Deploy Production Server](../../.github/workflows/deploy-production.yml)，填写原镜像摘要和镜像记录的完整源码提交。手动部署不改镜像标签，也不会还原数据库。

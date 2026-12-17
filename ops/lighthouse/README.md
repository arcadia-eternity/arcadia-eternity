# 香港官服

GitHub Actions 自动部署，[Grafana](../../docs/guides/observability.md) 每 30 秒接收指标。

```sh
cd /opt/battle  # root
docker compose ps
docker compose logs -f --tail 100
docker compose up -d --wait  # 修改 runtime.env 后应用
```

[运行配置](runtime.env.example) 放在 `runtime.env`，`.env` 固定镜像摘要，`state/` 存放数据，`backup/` 保存本机备份。重启会结束所有房间。

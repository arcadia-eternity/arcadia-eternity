# 香港官服运维

网站沿用 Pages。客户端连接 `https://api.battle.yuuinih.com`，DNS 直指香港轻量云主机。Nginx 终止 TLS，转发 HTTP 和 WebSocket 到 `127.0.0.1:8102`。Certbot 使用 HTTP-01 和 `/var/www/html` 续期，保留公网 80、443 端口。SSH 使用公钥登录。

## 发布

GitHub 仓库变量 `PRODUCTION_HOST=lighthouse` 时，生产镜像构建成功后触发 Deploy to Hong Kong，Fly 部署任务跳过。手动部署需提供 GHCR 的完整 sha256 摘要和 40 位源码提交。Build Production Docker Image 的 `stage_only` 只发布候选镜像。部署脚本验证镜像的 revision，当前镜像健康时跳过重启。

Actions 使用 `LIGHTHOUSE_HOST`、`LIGHTHOUSE_KNOWN_HOSTS` 和 `LIGHTHOUSE_DEPLOY_KEY`。通过云助手核对 SSH 主机公钥。CI 公钥在 ubuntu 用户的 authorized_keys 中使用以下前缀，密钥轮换时保留限制。

```text
restrict,command="sudo -n /usr/local/sbin/battle-deploy"
```

运维脚本由管理员单独安装，发布工作流只更新应用镜像。在主机上以 root 从本目录安装。

```sh
install -m755 deploy /usr/local/sbin/battle-deploy
install -m755 backup /etc/cron.daily/battle-backup
install -m644 nginx.conf /etc/nginx/sites-available/battle
ln -sfn /etc/nginx/sites-available/battle /etc/nginx/sites-enabled/battle
nginx -t && systemctl reload nginx
```

`/opt/battle` 仅 root 可访问，保留 `crossdomain.xml`、`runtime.env`（0600）和 `state/`（容器 UID 1001）。配置基于迁移时 fly.toml 的 env，加上邮件、GitHub 登录和 Grafana 凭据。后续配置变更单独同步到主机。官服开启 `ARCADIA_SERVER_EFFECT_RUNTIME=native`，只允许可信内容。确认变更后在维护窗口重建容器。

## 备份和恢复

每天由 cron 运行一次，SQLite 使用在线备份，工作区文件在归档期间应避免发布变更。每天的归档保留 14 天，部署停服备份保留 30 天，迁移原件 `backup/state.tgz` 单独保留。备份均在系统盘，另行安排异地备份才能应对整盘故障。密钥需单独保管。

恢复前先将归档解到独立目录，核对 identity.json、工作区和 SQLite 的 integrity_check。停止 battle 并保留现有目录，将验证过的目录以 UID 1001 挂载到 /app/state，使用对应版本启动。需要升级时先核对 server db status，再按需显式执行 server db migrate。部署失败时脚本尝试重启原容器，不会自动回滚数据库。每次重启都会结束内存中的房间。

## 旧入口

Fly 的 test-battle 只运行 `node /app/legacy.mjs`，由 Machine 文件注入脚本，`BATTLE_ORIGIN_IP` 指向香港公网 IPv4。变更 IP 时同时更新 DNS、Fly 和部署主机配置。Fly 卷只保留切换时的快照。禁止在旧卷上直接启动官服，回迁前须停写并同步最新数据，始终保持单实例写入。

验收时核对新旧地址的 /health、/api/v1/server-info（包括 bootId）和 Socket.IO WebSocket 握手，确认网页与桌面来源可跨域访问。

# 云端部署示例

这里放的是「同一份 server.mjs 跑在 Linux 服务器上」的最小配置：

| 文件 | 用途 |
|---|---|
| `norma.service` | systemd 单元（监听 127.0.0.1:8787，数据在 `/opt/norma/data`） |
| `nginx-norma.conf` | Nginx 反向代理 + 80 端口（HTTPS 交给 certbot） |

完整步骤见 [../docs/03-云端部署.md](../docs/03-云端部署.md)。

要点：

1. 不要直接把 8787 暴露到公网，让 Nginx 做入口；
2. 生产环境务必上 HTTPS；
3. 开放注册的实例要限制 `/api/register`，或者建好账号后关闭；
4. 定期备份 `/opt/norma/data`。

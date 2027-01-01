# 密钥、邮件与 TLS

`config.json` 只记录路径，`.env` 只放非敏感参数。密钥和私钥不会随部署包或镜像分发。

<a name="exercise-files"></a>

## 演练自动初始化 {#exercise-files}

[单文件部署](../guide/quick-start.md)把五个宿主机目录挂载到容器。首次启动时，`db` 入口先确认五个目录都为空，再以 root 设置权限、随机生成各角色口令、KEK 和自签证书。入口随后通过 `gosu postgres` 降权，由 PostgreSQL 用户建库建表。数据库就绪后启动核心，入口服务等待核心健康。

| 宿主机目录 | 内容 | 访问边界 |
| --- | --- | --- |
| `./data/db` | PostgreSQL 17 数据库、角色口令及校验文件 `.materials` | 仅 `db` 挂载，顶层目录 `0:70`、`0710`，数据库进程使用 `70:70` |
| `./data/keys` | `kek` 与 `runtime` | `65531:65532`、`0700`，核心只读挂载到 `/run/tide` |
| `./data/tls` | `tls.crt`、`tls.key` 与 `listener.conf` | `65532:65532`、`0700`，入口只读挂载到 `/run/tide` |
| `./data/state` | 核心运行状态 | `65531:65532`、`0700`，核心读写 `/var/lib/tide` |
| `./data/files` | 附件 | `65531:65532`、`0710`，核心读写 `/srv/files`，入口只读挂载 |

`db` 通过 `/provision/core` 和 `/provision/edge` 写入凭据，通过 `/provision/state` 和 `/provision/files` 设置状态与附件目录的权限。降权后的数据库进程无权读取这四个目录。口令和 KEK 使用 32 字节随机数，编码为 64 位十六进制。凭据文件权限为 `0400`，核心启动时独立检查 KEK 文件的属主、权限及只读挂载。

自签证书的使用者备用名称取自 `TIDE_ORIGIN`，有效期 365 天。同一主机名重建时复用有效证书。主机名改变或证书到期后，再启动数据库容器会用原私钥重签自签证书。可只读取公开证书进行验证。

```bash
docker compose exec -T edge cat /run/tide/tls.crt |
  curl -fsS --noproxy '*' --cacert /dev/stdin https://127.0.0.1:8443/api/v1/platform
```

::: warning 保留完整的 ./data/
`docker compose down` 会保留这五个目录。请勿单独替换密钥、删除目录或递归修改属主。重启时如果凭据校验失败或状态、附件目录权限不符，数据库入口会停止。请核对挂载位置并从[同一份备份](../ops/backup-recovery.md#compose-data)恢复。
:::

## 站点证书

根目录入口在容器内监听 `8443`。HTTPS 来源使用 TLS 1.3。`db` 根据 `TIDE_ORIGIN` 生成入口的 `listener.conf`。使用可信 CA 签发的证书时，保留 `./data/tls:/run/tide:ro`，只给 `edge.volumes` 增加两个只读文件挂载。私钥仅供入口用户读取。不要把外部证书写回自动管理的 `./data/tls`。

```yaml
- /etc/cyctf/tls/fullchain.pem:/run/tide/tls.crt:ro
- /etc/cyctf/tls/privkey.pem:/run/tide/tls.key:ro
```

更新证书后重建入口，验证浏览器使用的域名、证书链和过期时间。根据实际出口设置 `budget.conf`，保留内部下载路径、安全响应头和回环健康检查。

通过 `.env` 或环境变量将 `TIDE_ORIGIN` 设为浏览器实际访问的来源，含非默认端口。核对其中的主机名与证书、SNI 和 Nginx 的 `server_name` 一致。靶机 HTTP 入口使用单独的通配证书。例如 `*.example.invalid` 不能覆盖 `task.lab.example.invalid` 这样的多级名称，应为对应的 `*.lab.example.invalid` 配置证书。

<a name="smtp"></a>

## SMTP 与 STARTTLS {#smtp}

`mail.smtpFile` 留空时仅使用本机测试邮箱。需要真实投递时，单独只读挂载 SMTP 账号文件并填写容器内路径，例如宿主机 `core/smtp.json` 对应容器内 `/run/tide/smtp.json`。该文件由核心运行用户所有，权限 `0400`，最大 64 KiB，顶层是包含 1 至 50 个账号对象的 JSON 数组。

| 账号字段 | 类型 | 说明 |
| --- | --- | --- |
| `host`、`port` | 字符串、整数 | 提供 STARTTLS 的主机名及端口，端口范围 1 至 65535，主机名不含协议或端口 |
| `from` | 字符串 | 服务商允许使用的发件邮箱 |
| `login`、`password` | 字符串 | 仅在外部文件中配置，使用服务商提供的账号和专用授权凭据 |
| `provider` | 字符串 | 可选。默认按主机名归组，同一主机不能分配多个服务商标识 |
| `accountPerMinute` | 正整数 | 单账号的每分钟发送上限 |
| `providerPerMinute` | 正整数 | 同一服务商的共享上限，各账号保持一致 |
| `domainPerMinute` | 正整数 | 收件域名的共享上限，所有账号保持一致 |

核心先建立 SMTP 连接，要求服务端声明 STARTTLS。升级后以 TLS 1.2 或更高版本核验证书链和主机名，再使用 AUTH PLAIN。应选择服务商明确支持 STARTTLS 的端口。仅支持隐式 TLS 的端口不能替代这一流程。正式部署时请为 SMTP 配置受限的网络出口。

以下命令由文件所有者执行，`TIDE_SMTP` 指向当前主机可读的绝对路径。第一条只检查本地首个账号的格式。第二条仅用于获准的发信测试，需交互确认本人收件地址和发送意图。

```bash
python3 -ISB scripts/mail_probe.py "$TIDE_SMTP"
python3 -ISB scripts/mail_probe.py --send-self "$TIDE_SMTP"
```

服务端接受邮件后仍要核对收件箱。发送结果不明时先查回执，不要反复发送。

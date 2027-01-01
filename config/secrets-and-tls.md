# 密钥、邮件与 TLS

核心只需一份只读 [`config.json`](./config-json.md)。`.env` 只放非敏感参数。实际配置可能直接包含主密钥、数据库口令、SMTP 账号和集群身份，须限制访问并加密备份，严禁提交、打印或打入镜像。

## 自定义凭据

- 将 `./config.json:/etc/cyctf/config.json:ro` 仅挂载给 `core`，建议由 `65531:65532` 持有，权限 `0400`。文件最大 256 KiB，不能使用符号链接、多硬链接或组和其他用户可写的文件。
- `security.kek` 可填 32 字节非零随机密钥的 64 位十六进制编码。此时核心校验配置所在挂载的 `ST_RDONLY` 标记，只改文件权限不够。留空则读取 `/run/tide/kek`，也须只读挂载。
- `database.runtimePassword` 和 `database.schemaPassword` 分别用于常驻服务和独立迁移命令。省略或留空时读取 `/run/tide/runtime` 或 `/run/tide/schema`，只使用当前角色。回退文件由运行用户持有，权限 `0400`。
- 根目录 Compose 推荐保留默认值。自定义数据库口令不会更改数据库角色，改填或清空 KEK 也不会转换旧数据。务必保留能解开原数据的密钥。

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

`mail.accounts` 缺省或为 `[]` 时使用本机测试邮箱。启用真实邮件时，按[字段表](./config-json.md)填写 1 至 50 个账号。下面展示单账号的最小结构，保留域名和空口令只供说明，启用前须替换为服务商实际提供的值。

```json
{
  "mail": {
    "accounts": [
      {
        "host": "smtp.example.invalid",
        "port": 587,
        "from": "sender@example.invalid",
        "login": "sender@example.invalid",
        "password": ""
      }
    ]
  }
}
```

默认每分钟每账号最多 10 封、同一服务商合计 30 封、同一收件域合计 20 封。`provider` 缺省时使用 SMTP 主机名归组。同一服务商的限额必须一致，所有账号的收件域限额也必须一致。

核心先建立 SMTP 连接，要求服务端声明 STARTTLS。升级后以 TLS 1.2 或更高版本核验证书链和主机名，再使用 AUTH PLAIN。应选择服务商明确支持 STARTTLS 的端口。仅支持隐式 TLS 的端口不能替代这一流程。正式部署时请为 SMTP 配置受限的网络出口。

在源码根目录由文件所有者执行以下命令。将 `TIDE_CONFIG` 设为宿主机上的配置文件绝对路径，探测工具要求文件权限为 `0400`。第一条只检查本地首个账号的格式。第二条仅用于获准的发信测试，需交互确认本人收件地址和发送意图。

```bash
python3 -ISB scripts/mail_probe.py "$TIDE_CONFIG"
python3 -ISB scripts/mail_probe.py --send-self "$TIDE_CONFIG"
```

服务端接受邮件后仍要核对收件箱。发送结果不明时先查回执，不要反复发送。

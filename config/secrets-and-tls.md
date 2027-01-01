# 密钥、邮件与 TLS

核心只需一份只读 [`config.json`](./config-json.md)。`.env` 只放非敏感参数。实际配置可能直接包含主密钥、数据库口令、SMTP 账号和集群身份，须限制访问并加密备份，严禁提交、打印或打入镜像。

## 自定义凭据

- 将 `./config.json:/etc/cyctf/config.json:ro` 仅挂载给 `core`，建议由 `65531:65532` 持有，权限 `0400`。文件最大 256 KiB，不能使用符号链接、多硬链接或组和其他用户可写的文件。
- `security.kek` 可填 32 字节非零随机密钥的 64 位十六进制编码。此时核心校验配置所在挂载的 `ST_RDONLY` 标记，只改文件权限不够。留空则读取 `/run/tide/kek`，也须只读挂载。
- `database.runtimePassword` 和 `database.schemaPassword` 分别用于常驻服务和独立迁移命令。省略或留空时读取 `/run/tide/runtime` 或 `/run/tide/schema`，只使用当前角色。回退文件由运行用户持有，权限 `0400`。
- 根目录 Compose 推荐保留默认值。自定义数据库口令不会更改数据库角色，改填或清空 KEK 也不会转换旧数据。务必保留能解开原数据的密钥。

<a name="exercise-files"></a>

## 单文件部署的四个数据目录 {#exercise-files}

[单文件部署](../guide/quick-start.md)首次启动时，`db` 入口检查四个目录均为空，设置属主和权限，生成数据库角色口令和 KEK。随后通过 `gosu postgres` 降权，由 PostgreSQL 用户初始化数据库。`core` 和 `edge` 全程以非 root 身份运行。

| 宿主机目录 | 内容 | 访问边界 |
| --- | --- | --- |
| `./data/db` | PostgreSQL 17 数据库、角色口令及校验文件 `.materials` | 仅 `db` 挂载，顶层目录 `0:70`、`0710`，数据库进程使用 `70:70` |
| `./data/keys` | `kek` 与 `runtime` | `65531:65532`、`0700`，核心只读挂载到 `/run/tide` |
| `./data/state` | 核心运行状态 | `65531:65532`、`0700`，核心读写 `/var/lib/tide` |
| `./data/files` | 附件 | `65531:65532`、`0710`，核心读写 `/srv/files`，入口只读挂载 |

每个口令和 KEK 由 32 字节独立随机数生成，编码为 64 位十六进制，文件权限为 `0400`。重建时复用数据库、角色口令与 KEK。若材料缺失或不匹配，请从[同一恢复点](../ops/backup-recovery.md#compose-data)恢复，切勿重置密钥。

<a name="reverse-proxy"></a>

## 宿主机 Nginx 终结 HTTPS {#reverse-proxy}

根目录编排的 `edge` 只提供 HTTP，容器不生成、保存或加载站点证书。以下示例适用于反向代理与 Docker 在同一台宿主机的情况。

在宿主机 Nginx 的 `http` 上下文加入下列站点，替换域名和两条证书路径。`.env` 中只需设置 `TIDE_ORIGIN=https://ctf.example.org`。如果修改了 `TIDE_PORT`，请同步修改 `proxy_pass` 的端口。

```nginx
server {
    listen 443 ssl;
    server_name ctf.example.org;
    ssl_certificate     /etc/letsencrypt/live/ctf.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ctf.example.org/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    add_header Strict-Transport-Security "max-age=31536000" always;
    client_max_body_size 101m;
    access_log off;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header Connection "";
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_read_timeout 1h;
    }
}
```

保留浏览器的 `Host`（含非默认端口）和原始 `Origin`，不要把所有请求的 `Origin` 改成站点地址。关闭代理缓冲以便实时转发 SSE。上传上限与内层入口一致。确认域名和证书可长期提供 HTTPS 后再启用 HSTS。用 `nginx -t` 检查配置，成功后再重载 Nginx。

宿主机到 `edge` 使用 HTTP，勿将回源端口开放给公网。Docker 默认在所有接口发布端口，请通过云安全组或适用于 Docker 转发流量的防火墙规则限制来源。外层代理负责证书续期和 HSTS，核心按 `TIDE_ORIGIN` 校验请求来源、设置 Secure Cookie 并生成 HTTPS 邮件链接。

代理启动后分别检查回源和对外入口。两次请求均应返回 HTTP 200，公网检查使用系统信任的证书链。

```bash
curl -fsS --noproxy '*' -H 'Host: ctf.example.org' -H 'Origin: https://ctf.example.org' \
  http://127.0.0.1:8080/api/v1/platform
curl -fsS https://ctf.example.org/api/v1/platform
```

Docker 与 Kubernetes 的题目 HTTP 端口均为明文直连。使用与主站隔离的 `arena.publicHost`，限制访问来源，避免共享 Cookie 或继承主站 HSTS。集群 API 使用 HTTPS，`arena.kubernetes.ca` 验证服务端身份，受限令牌仅由核心持有。Docker Socket 或代理只授权给核心，切回独立集群后撤销。详见[靶机驱动](./arena.md)。

<a name="smtp"></a>

## SMTP 发信与证书 {#smtp}

`mail.accounts` 缺省或为 `[]` 时使用本机测试邮箱。启用真实邮件时，按[字段表](./config-json.md)填写 1 至 50 个账号。下例配置 465 端口和中文发信人。示例地址和授权码占位符必须替换成服务商提供的值。

```json
{
  "mail": {
    "accounts": [
      {
        "host": "smtp.example.invalid",
        "port": 465,
        "from": "sender@example.invalid",
        "senderName": "创宇 CTF",
        "login": "sender@example.invalid",
        "password": "<SMTP_AUTH_CODE>",
        "tls": "auto",
        "bypassCertVerify": false
      }
    ]
  }
}
```

默认每分钟每账号最多 10 封、同一服务商合计 30 封、同一收件域合计 20 封。`provider` 缺省时使用 SMTP 主机名归组。同一服务商的限额必须一致，所有账号的收件域限额也必须一致。

### 端口与认证

| 服务商要求 | `port` | `tls` | 连接顺序 |
| --- | --- | --- | --- |
| SSL/TLS、SMTPS | `465` | 省略、`""` 或 `"auto"` | 先完成 TLS 握手，再读取 SMTP 欢迎语 |
| STARTTLS | `587` 或其他非 465 端口 | 省略、`""` 或 `"auto"` | 先读取欢迎语并发送 EHLO，升级加密后重新获取认证方式 |
| 非标准端口 | 服务商指定值 | `"implicit"` 或 `"starttls"` | 显式设置优先于端口推断 |

465 的握手顺序参见 [RFC 8314 第 3.3 节](https://www.rfc-editor.org/rfc/rfc8314.html#section-3.3)。两种方式均要求 TLS 1.2 或更高版本。只有加密通道验证通过，核心和探针才会认证。服务端同时提供两种机制时优先使用 `AUTH PLAIN`，仅提供 `LOGIN` 时使用 `AUTH LOGIN`，按两轮挑战发送用户名和口令。认证失败不会切换机制重试，也不会退回明文。正式部署请限制 SMTP 网络出口。

`senderName` 是收件人在邮件头看到的名称。中文自动编码，逗号、引号等按邮件地址格式转义。留空时只显示 `from`。信封 `MAIL FROM` 始终使用裸邮箱地址。

::: warning 服务器身份验证
`bypassCertVerify` 默认 `false`。跳过证书验证会让冒充 SMTP 服务器的一方获得发信凭据和邮件内容。核心与探针拒绝 `true`。请用证书覆盖的 SMTP 主机名连接，确保服务端提供完整证书链。企业私有 CA 需要分别加入核心容器和探针主机的信任库。仅更换主站 HTTPS 证书不会改变 SMTP 连接。
:::

使用企业私有 CA 时，可在 `core.volumes` 下追加以下只读挂载，再重建 `core`。先核实证书来源与指纹，只挂载 CA 公共证书，保留镜像自带的系统证书包。此信任对核心的其他系统信任库连接也生效。探针在宿主机上运行，需单独导入同一受信 CA。

```yaml
- ./organization.crt:/etc/ssl/certs/organization.crt:ro
```

### 单次验证

在源码根目录由文件所有者执行以下命令。将 `TIDE_CONFIG` 设为宿主机上的配置文件绝对路径，探测工具要求文件权限为 `0400`。若使用独立账号数组，将下方路径变量换为 `TIDE_SMTP`。第一条只检查本地首个账号的格式。第二条仅用于获准的发信测试，需交互确认本人收件地址和发送意图。

```bash
python3 -ISB scripts/mail_probe.py "$TIDE_CONFIG"
python3 -ISB scripts/mail_probe.py --send-self "$TIDE_CONFIG"
```

| 探针结果 | 下一步 |
| --- | --- |
| `tls_failed` | 检查端口、隐式 TLS 或 STARTTLS、证书主机名和信任链 |
| `auth_failed` | 核对 SMTP 服务是否已开启、认证机制、登录名和授权码 |
| `delivery_failed sent=unknown` | 先查服务商回执，避免重复投递 |
| `accepted` | 服务端已接受，仍需确认收件箱 |

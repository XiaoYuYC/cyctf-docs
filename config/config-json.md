# config.json 配置参考

**默认部署不需要创建 `config.json`。** 镜像内置 `{}`，只有覆盖监听地址、存储目录、数据库、主密钥或 Docker 接口等 14 个基础设施字段时才需要这个文件。

邮件、附件外链、动态题靶机共 28 个字段由平台管理员在 **办赛后台 → 认证与策略** 管理。和[人机验证](./captcha.md)一样，它们保存在 PostgreSQL，保存后即时生效，无需重建容器。见[后台运行设置](#runtime-settings)。

::: warning 尚未执行迁移 032 的站点
在旧驱动仍可用时先回收所有实例和排队请求。确认具备可恢复备份、原 KEK、管理员复核方式和安全保管的服务凭据。迁移 `032` 只创建空设置，不导入旧文件。请在启动新版核心前从 JSON 删除 `mail`、`storage.trustedFiles` 和 `arena`，即使是空值也不能保留。自定义 Docker 接口改用顶层 `dockerSocket`。按[升级步骤](../ops/production.md#database-upgrade)迁移数据库，再到后台重新录入并验证。
:::

已执行 `032` 的站点升级到 `033` 无需修改 `config.json`。[赛后题解时限](../guide/index.md#writeups)由主办方在各场赛事中设置。

## 挂载与加载顺序

1. 根目录 Compose 默认将 `TIDE_CONFIG` 设为 `/etc/cyctf/config.json`。如需覆盖，请在编排目录创建 `config.json`，让核心用户 `65531:65532` 可读，建议权限 `0400`。在 `core.volumes` 取消下行的注释，保留 `./data/` 的全部挂载。

   ```yaml
   - ./config.json:/etc/cyctf/config.json:ro
   ```

2. 文件须为规范绝对路径指向的单链接普通文件，最大 **256 KiB**。路径各级不能是符号链接，文件不能由组或其他用户写入。仅接受一个 UTF-8 JSON 对象，拒绝未知字段、重复键、`null`、类型错误和尾随内容。内联 KEK 还要求操作系统确认挂载只读。
3. 核心先应用默认值，再读取 JSON，最后使用表中列出的显式环境变量覆盖对应值，包括空字符串。表中 `—` 表示没有环境变量覆盖。更改配置后执行 `docker compose up -d --force-recreate core edge`，按[快速部署](../guide/quick-start.md)核对健康状态。
4. **站点来源 `TIDE_ORIGIN` 和库名 `PGDATABASE` 只通过环境变量设置**。根目录 Compose 可从 `.env` 读取，分别默认 `http://127.0.0.1:8080` 和 `tide_exercise`。直接运行 `serve` 或 `migrate` 时必须提供 `TIDE_ORIGIN`。启用 JSON 且未设置 `PGDATABASE` 时默认 `tide_live`，显式空值无效。核心不会自行读取 `.env`。

::: info 纯环境变量部署
未设置 `TIDE_CONFIG` 或其值为空时，原有部署仍可通过 `TIDE_DB_PASSWORD`、`TIDE_KEK` 指定凭据文件路径。启用 JSON 时这两个路径变量不参与解析。无论是否使用 JSON，三组后台设置都只从 PostgreSQL 加载。
:::

## 精简版 config.json

使用全部默认值。直接运行根目录 Compose 的效果与下例相同。

```json
{}
```

## 完整版 config.json

以下 14 项全部可选。仅保留需要覆盖的项即可。口令和主密钥留空时使用现有只读挂载，示例中不含真实凭据。

```json
{
  "server": {
    "addr": "0.0.0.0:8080",
    "accel": true,
    "web": ""
  },
  "storage": {
    "home": "/var/lib/tide",
    "files": "/srv/files"
  },
  "database": {
    "host": "db",
    "port": 5432,
    "sslMode": "disable",
    "runtimeUser": "tide_runtime",
    "runtimePassword": "",
    "schemaUser": "tide_schema",
    "schemaPassword": ""
  },
  "security": {
    "kek": ""
  },
  "dockerSocket": "/var/run/docker.sock"
}
```

字段表中，**可选（有默认值，不可设空）** 表示省略后使用默认值，显式清空会报错。其余字段的留空行为见各行。

## server · 站点入口

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `server.addr` | 字符串 | 可选（有默认值，不可设空） | `0.0.0.0:8080` | `TIDE_ADDR` | 核心监听地址，包含端口。根目录 Nginx 上游使用 `core:8080` |
| `server.accel` | 布尔值 | 可选 | `true` | `TIDE_ACCEL` | 默认由 Nginx 转发附件。设为 `false` 时改由核心直传。环境变量 `1`、`true` 开启，`0`、`false` 或空字符串关闭 |
| `server.web` | 字符串 | 可选 | `""` | `TIDE_WEB` | Go 直接提供前端页面时填写构建目录。留空时由独立入口提供前端 |

## storage · 数据和附件

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `storage.home` | 字符串 | 可选（有默认值，不可设空） | `/var/lib/tide` | `TIDE_HOME` | 核心私有状态目录，根目录 Compose 对应 `./data/state` |
| `storage.files` | 字符串 | 可选（有默认值，不可设空） | `/srv/files` | `TIDE_FILES` | 附件目录。核心读写、入口只读，二者共享 `./data/files` |

## database · PostgreSQL

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `database.host` | 字符串 | 可选（有默认值，不可设空） | `db` | `PGHOST` | 单个非空主机，不使用逗号拼接多个地址 |
| `database.port` | 整数 | 可选（有默认值，不可设空） | `5432` | `PGPORT` | JSON 使用 1 至 65535 的整数，`0` 和空字符串均无效 |
| `database.sslMode` | 字符串 | 可选（有默认值，不可设空） | `disable` | `PGSSLMODE` | 使用 `disable` 关闭数据库 TLS，省略时也采用此值。`""` 和空的 `PGSSLMODE` 均无效。跨主机连接应启用证书和主机名校验 |
| `database.runtimeUser` | 字符串 | 可选（有默认值，不可设空） | `tide_runtime` | `PGUSER` | 服务和其他需要数据库的非迁移命令使用的受限账号 |
| `database.runtimePassword` | 字符串 | 可选 | `""` | `—` | 运行角色口令，省略或留空使用 `/run/tide/runtime` |
| `database.schemaUser` | 字符串 | 可选（有默认值，不可设空） | `tide_schema` | `PGUSER` | 仅 `migrate` 选用的结构账号 |
| `database.schemaPassword` | 字符串 | 可选 | `""` | `—` | 结构角色口令，省略或留空使用 `/run/tide/schema` |

每条命令只选择一个角色。`PGUSER` 会覆盖选定的用户名，不改变口令来源。内联口令须与数据库中已有角色匹配，不会创建角色或修改其口令。根目录 Compose 已由 `db` 初始化结构，常驻 `core` 无需结构账号口令。

## security · 主密钥

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `security.kek` | 字符串 | 可选 | `""` | `—` | 32 个随机字节编码成 64 个十六进制字符，禁止全零。省略或留空使用 `/run/tide/kek` |

配置内联 KEK 时必须以 `:ro` 挂载 `config.json`。仅对可写挂载上的文件设置 `0400` 不能通过检查。默认回退的凭据文件须由当前用户持有、权限 `0400`，KEK 文件也必须只读挂载。详见[密钥保管](./secrets-and-tls.md)。

## dockerSocket · Docker 接口

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `dockerSocket` | 字符串 | 可选（有默认值，不可设空） | `/var/run/docker.sock` | `TIDE_DOCKER_SOCKET` | 顶层字段。规范的绝对套接字路径，或仅核心可访问的 `http://` 受限代理地址，不含凭据、路径、查询或片段 |

后台只读展示这个地址。指定地址不会自动挂载 Socket 或开启动态题。若用代理，在 `core.environment` 显式传入变量或挂载自定义 JSON。参见[Docker 授权方式](./arena.md)。

<a name="runtime-settings"></a>

## 后台运行设置 {#runtime-settings}

以下为后台表单与 API 的字段名，**不要粘贴到配置文件中**。各次保存、试投、预检和导出都需要平台管理权限、本人复核与当前版本。如果版本已变，请重读确认后再操作。服务端只返回口令与令牌是否已保存。后台设置表中的必填条件指添加账号或启用相应驱动时的要求。

### 附件可信外链

| 后台字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `trustedFiles` | 字符串数组 | 保存时必填 | 默认 `[]`，最多 256 项。每项仅填纯主机名或 IP，不带协议、端口、路径或通配符。仅允许对应主机的 HTTPS 外链 |

保存空列表关闭所有外链。移除主机后，旧链接也停止提供，已上传到平台的附件仍可用。

### mail.accounts[] · 每个发信账号

在「出站邮件设置」中管理 0 至 50 个账号。保存设置始终只验证本人登录密码。清空并保存后会清除已存口令并切回本机测试邮箱。详见[首次配置和故障修复](./secrets-and-tls.md#smtp)。

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `host` | 字符串 | 必填 | SMTP 主机名，不带协议和端口，须与证书匹配 |
| `port` | 整数 | 必填 | 1 至 65535。自动模式下 465 使用隐式 TLS，其他端口（含 587）使用 STARTTLS |
| `tls` | 字符串 | 可选 | 默认 `"auto"`。`"implicit"` 强制隐式 TLS，`"starttls"` 强制先连接再升级，均要求 TLS 1.2 或更高版本 |
| `bypassCertVerify` | 布尔值 | 可选 | 默认 `false`。仅可省略或设为 `false`。核心拒绝 `true`，始终校验证书链和主机名 |
| `from` | 字符串 | 必填 | 服务商允许的单个裸邮箱地址，用作 SMTP 信封发件人 |
| `senderName` | 字符串 | 可选 | 默认 `""`。仅影响邮件头，最多 120 个字符，可用中文。禁止纯空白、控制字符、格式控制符和换行 |
| `login` | 字符串 | 必填 | 非空登录名，同一服务商下不得重复 |
| `password` | 字符串 | 首次或更换目标时必填 | SMTP 口令或授权码，最多 4096 字节。同一服务商、登录名、主机和端口留空沿用 |
| `provider` | 字符串 | 可选 | 默认按主机名归组，同一主机只能归属一个服务商 |
| `accountPerMinute` | 正整数 | 可选 | 默认 `10`，单账号每分钟发送上限 |
| `providerPerMinute` | 正整数 | 可选 | 默认 `30`，同一服务商的账号共享且设置须一致 |
| `domainPerMinute` | 正整数 | 可选 | 默认 `20`，同一收件域共享，所有账号设置须一致 |

账号认证优先使用 `AUTH PLAIN`，只提供 `LOGIN` 时自动改用 `AUTH LOGIN`。若认证被拒绝，先核对授权码和账号权限。详见[端口选择及验证步骤](./secrets-and-tls.md#smtp)。

### 动态题靶机

| 后台字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `type` | 字符串 | 保存时必填 | 默认 `""`，表示关闭。`docker` 用于受控试解，`kubernetes` 用于独立集群 |
| `publicHost` | 字符串 | 启用时必填 | 可达的主机名或 IP，不带协议、端口、路径或 IPv6 方括号。请与主站隔离 |

仅保存当前驱动的设置。切换、关闭或修改前，须撤回排队请求、回收试解环境与所有未释放的实例，否则返回 `409`。保存成功后立即预检。详见[切换步骤](./arena.md)。

### arena.docker · 单机 Docker

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `firstPort` | 整数 | 可选 | 默认 `24000`，宿主机端口池起点，至少 1024 |
| `lastPort` | 整数 | 可选 | 默认 `24999`，不小于起点且不超过 65535 |
| `slots` | 整数 | 可选 | 默认 `0`，用 Engine 的 CPU 与内存测算等价槽位，正整数指定上限 |
| `poolMiB` | 整数 | 可选 | 默认 `0`，根据 Engine 总内存估算，正整数指定内存池大小，至少 320 MiB 才能容纳一个实例 |
| `network` | 字符串 | 可选 | 默认 `cyctf-challenges`，独占桥接网络，不可使用 `host`、`bridge`、`none` |
| `runtime` | 字符串 | 可选 | 默认 `""`，使用 Engine 默认运行时。选择 `runsc` 前需在宿主机注册 |

### arena.kubernetes · 独立集群

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `server` | 字符串 | 必填 | Kubernetes API 的 HTTPS 地址，可含端口，禁止用户信息、路径、尾斜杠、查询和片段 |
| `ca` | 字符串 | 必填 | 集群 CA 的 PEM 证书正文。表单中保留原始换行，无需额外 Base64 编码 |
| `token` | 字符串 | 首次或更换目标时必填 | 受限 ServiceAccount 令牌，至少 20 字节，无空白和控制字符。同一 API 地址和 CA 留空沿用 |
| `namespace` | 字符串 | 可选 | 默认 `tide-arena`，1 至 63 位小写字母、数字或连字符，首尾须为字母或数字。禁止 `default`、`kube-system`、`kube-public`、`kube-node-lease`、`tide-control` |
| `firstPort` | 整数 | 可选 | 默认 `30000`，NodePort 起点，至少 1024 |
| `lastPort` | 整数 | 可选 | 默认 `32767`，不小于起点且不超过 65535，整段必须在集群实际允许的 NodePort 范围内 |
| `runtimeClass` | 字符串 | 可选 | 默认 `tide-runsc`。可填合法的 RuntimeClass 名称。显式 `""` 不设置 `runtimeClassName`，适用于普通 k3s/k3d 测试 |

HTTP 与 TCP 各占一个独立端口。集群端口池全群共享，扩容不会增加端口数量。核心按节点可分配的 CPU、内存自动汇总容量，不需要填写节点清单。导出隔离清单可省略 CA 和令牌，保存和连通性预检需要有效凭据。退出 Kubernetes 模式并保存会删除令牌。

## 哪些命令读取配置

| 命令 | 读取范围 |
| --- | --- |
| `migrate` | 使用结构账号应用迁移，不需要回退的 KEK 文件 |
| `serve` | 使用运行账号，核对结构和只读 KEK，从 PostgreSQL 加载邮件、可信外链与靶机驱动 |
| `probe` | 从 `server.addr` 取端口，请求本机 `127.0.0.1` 的 `/healthz`，不连接数据库、SMTP 或集群 |

以上命令都会先核对文件和 JSON 结构。`probe` 只做健康请求，不能代替 `serve` 对凭据与运行配置的校验。

用 `TIDE_ORIGIN=http://127.0.0.1:8080 bin/core check-config < config.json` 可在源码构建后检查 JSON 结构和基础设施参数。命令不读取回退密钥，不验证只读挂载、网络连通性或实际权限。

## Compose 宿主机参数

根目录 Compose 自动创建[四个数据目录](./secrets-and-tls.md#exercise-files)。`TIDE_ORIGIN` 只传给核心，库名同时传给核心和数据库。入口始终监听 HTTP `8080`。默认值适用于未设置的变量，后三项留空时也会使用默认值。

::: warning 端口访问范围
Docker 默认在所有接口发布端口，设置回环来源不会限制网络访问。先用防火墙或云安全组限制来源。公网部署请用[宿主机 HTTPS 反向代理](./secrets-and-tls.md#reverse-proxy)，将 `TIDE_ORIGIN` 改为 `https://ctf.example.org`，不要向回源端口发送 TLS 流量。
:::

| 变量 | 是否必填 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | 可选 | 部署目录名 | 标识 Compose 项目，修改它不会改变 `./data/` 的位置 |
| `TIDE_PORT` | 可选 | `8080` | 宿主机 HTTP 端口，映射到 `edge` 的 `8080`。修改时同步调整外层代理的回源端口 |
| `TIDE_ORIGIN` | 可选 | `http://127.0.0.1:8080` | 浏览器实际来源，默认随映射端口变化。使用 `http://` 或 `https://`、域名或 IP 及可选端口。IPv6 加方括号。禁止路径、尾斜杠、查询参数和用户信息。仅 HTTPS 启用 Secure Cookie |
| `PGDATABASE` | 可选 | `tide_exercise` | 新建库名。与 `./data/db` 中已创建的库保持一致，修改此值不会重命名库 |

仅在主动取消 `core.group_add` 和 Socket 挂载的注释后，才需要 `DOCKER_GID`。在 Linux 宿主机执行 `stat -c %g /var/run/docker.sock` 取得实际组号。使用代理或独立集群时不要添加这两项。

可选的 `.env` 只填写需要的变量，禁止放入口令、私钥或 KEK。变更站点来源后在原目录用 `docker compose down` 和 `docker compose up -d` 重建服务，保留完整的 `./data/`。

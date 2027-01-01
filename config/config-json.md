# config.json 配置参考

**默认无需创建配置文件。** 镜像内置 `{}`。自定义核心时只需挂载一份只读 `config.json`，邮件账号、靶机控制材料、数据库口令和 KEK 都能直接写入其中。各分组均可省略，启用邮件或动态题时需补齐对应必填项。

::: warning 升级前核对
旧的 `*File` 字段即使留空也会被拒绝。请删除这些字段，将需要的值内联。内置数据库建议继续使用自动生成的凭据，已有站点必须沿用原 KEK 和库名。实际配置可能包含全部核心凭据，请勿打印、提交或写入镜像。
:::

## 挂载与加载顺序

1. 根目录 Compose 默认将 `TIDE_CONFIG` 设为 `/etc/cyctf/config.json`。如需覆盖，请在编排目录创建 `config.json`，让核心用户 `65531:65532` 可读，建议权限 `0400`。在 `core.volumes` 取消下行的注释，保留 `./data/` 的全部挂载。

   ```yaml
   - ./config.json:/etc/cyctf/config.json:ro
   ```

2. 文件须为规范绝对路径指向的单链接普通文件，最大 **256 KiB**。路径各级不能是符号链接，文件不能由组或其他用户写入。仅接受一个 UTF-8 JSON 对象，拒绝未知字段、重复键、`null`、类型错误和尾随内容。内联 KEK 还要求操作系统确认挂载只读。
3. 核心先应用默认值，再读取 JSON，最后使用表中列出的显式环境变量覆盖对应值，包括空字符串。表中 `—` 表示没有环境变量覆盖。更改配置后执行 `docker compose up -d --force-recreate core edge`，按[快速部署](../guide/quick-start.md)核对健康状态。
4. **站点来源 `TIDE_ORIGIN` 和库名 `PGDATABASE` 只通过环境变量设置**。根目录 Compose 可从 `.env` 读取，分别默认 `http://127.0.0.1:8080` 和 `tide_exercise`。直接运行 `serve` 或 `migrate` 时必须提供 `TIDE_ORIGIN`。启用 JSON 且未设置 `PGDATABASE` 时默认 `tide_live`，显式空值无效。核心不会自行读取 `.env`。

::: info 纯环境变量部署
未设置 `TIDE_CONFIG` 或其值为空时，不应用 JSON 默认值。`scripts/local`、`scripts/lab` 和加固编排仍可使用环境变量指定独立凭据文件。`TIDE_DB_PASSWORD`、`TIDE_KEK`、`TIDE_SMTP`、`TIDE_ARENA` 这四个路径变量在 JSON 配置下不生效。
:::

## 完整示例

下例与源码根目录 `config.example.json` 一致。只需保留要更改的字段。**可选（有默认值，不可设空）**表示可省略，清空有效值会报错。**启用时必填**指启用对应功能后必须提供。嵌套表中的 `[]` 表示数组的每个元素。

```json
{
  "server": {
    "addr": "0.0.0.0:8080",
    "accel": true,
    "web": ""
  },
  "storage": {
    "home": "/var/lib/tide",
    "files": "/srv/files",
    "trustedFiles": []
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
  "mail": {
    "accounts": []
  },
  "arena": {
    "type": "",
    "images": [],
    "docker": {
      "socket": "/var/run/docker.sock",
      "publicHost": "127.0.0.1",
      "firstPort": 24000,
      "lastPort": 24031,
      "targets": [8080, 9000],
      "slots": 4,
      "poolMiB": 1280,
      "network": "cyctf-challenges",
      "runtime": ""
    },
    "kubernetes": {
      "nodes": [],
      "kubeconfig": {},
      "ca": "",
      "certificate": "",
      "key": "",
      "signingKey": ""
    }
  }
}
```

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
| `storage.trustedFiles` | 字符串数组 | 可选 | `[]` | `TIDE_TRUSTED_FILES` | 用 `[]` 清空可信附件主机列表。环境变量用英文逗号分隔。填写主机名或 IP，不写 URL 或路径 |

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

## mail · 出站邮件

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `mail.accounts` | 对象数组 | 可选 | `[]` | `—` | 省略或为空数组时使用本机测试邮箱。配置 1 至 50 个账号启用 [STARTTLS](./secrets-and-tls.md#smtp) |

### mail.accounts[] · 每个发信账号

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `host` | 字符串 | 必填 | SMTP 主机名，不带协议和端口，须与证书匹配 |
| `port` | 整数 | 必填 | 1 至 65535，服务端须支持 STARTTLS |
| `from` | 字符串 | 必填 | 服务商允许的单个发件邮箱 |
| `login` | 字符串 | 必填 | 非空登录名，同一服务商下不得重复 |
| `password` | 字符串 | 必填 | 非空 SMTP 口令或专用授权码 |
| `provider` | 字符串 | 可选 | 默认按主机名归组，同一主机只能归属一个服务商 |
| `accountPerMinute` | 正整数 | 可选 | 默认 `10`，单账号每分钟发送上限 |
| `providerPerMinute` | 正整数 | 可选 | 默认 `30`，同一服务商的账号共享且设置须一致 |
| `domainPerMinute` | 正整数 | 可选 | 默认 `20`，同一收件域共享，所有账号设置须一致 |

## arena · 动态题

省略 `arena` 或将 `arena.type` 留空会关闭动态题。`type` 只选择一个驱动，未选中的分组不会建立连接或校验凭据。整份文件仍会检查字段名、数据类型、重复键与 `null`。下表中两个驱动对象的默认值都是空对象，完整示例中的 Docker 端口和容量仅供参考。

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `arena.type` | 字符串 | 可选 | `""` | `—` | `""` 关闭，`docker` 单机试解，`kubernetes` 独立集群与网关 |
| `arena.images` | 字符串数组 | 可选 | `[]` | `—` | 两个驱动共用，0 至 256 项，摘要不得重复。省略或填 `[]` 时驱动正常启动，但不允许启动任何动态题实例。登记后仅允许使用名单中的镜像 |
| `arena.docker` | 对象 | 选择 docker 时必填 | `{}` | `—` | 仅供受控的单机搭建和试解。需要显式授权核心访问 Docker Engine |
| `arena.kubernetes` | 对象 | 选择 kubernetes 时必填 | `{}` | `—` | 正式对外赛推荐。包含独立节点清单和控制身份 |

建议用仓库路径加 `@sha256:` 和 64 位小写十六进制 manifest 摘要登记镜像。两个驱动都先检查 `targets` 的原始长度和端口范围，再对副本排序去重。例如 `[9000, 8080, 8080]` 会得到 `[8080, 9000]`，65 个相同端口仍会被拒绝。

旧版内联配置请把 `images` 留在 `arena`，将其余六项移入 `arena.kubernetes`，设置 `arena.type` 为 `kubernetes`。旧的平铺字段会被拒绝。纯环境变量部署的 `TIDE_ARENA` 文件格式不变。两种驱动的完整切换步骤见[靶机驱动与网关](./arena.md)。

### arena.docker · 单机 Docker

下表的必填条件为 `type` 选中 `docker`。只有本机试解时可以在 `arena.images` 使用 `sha256:` 加 64 位本机镜像 ID，或直接填写这 64 位。正式题从一开始就使用已预载的仓库 manifest 摘要。

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `socket` | 字符串 | 可选 | 默认 `/var/run/docker.sock`。可改为绝对 Socket 路径或 `http://socket-proxy:2375` 一类受限代理地址，不含凭据、路径、查询参数 |
| `publicHost` | 字符串 | 必填 | 浏览器可达的小写主机名或 IP，不带协议、方括号或端口。仅本机访问可填 `127.0.0.1` |
| `firstPort` | 整数 | 必填 | 宿主机端口池起点，至少 1024。HTTP 和 TCP 共用 |
| `lastPort` | 整数 | 必填 | 宿主机端口池终点，含本端口，不小于起点且不超过 65535 |
| `targets` | 整数数组 | 必填 | 1 至 64 个容器端口，范围 1024 至 65535。顺序任意，可重复，加载时自动去重并升序排列 |
| `slots` | 整数 | 必填 | 1 至 60，256 MiB 占 1 槽，512 MiB 占 2 槽 |
| `poolMiB` | 整数 | 必填 | 320 至 20889，每个实例按内存档位加 64 MiB 计入池 |
| `network` | 字符串 | 可选 | 默认 `cyctf-challenges`。独立 bridge，禁用 ICC。每个站点独占，不可用 `host`、`none` 或 `bridge` |
| `runtime` | 字符串 | 可选 | 默认 `""` 使用 Engine 默认运行时。仅在主机已安装并注册 gVisor 时填 `runsc` |

### arena.kubernetes · 独立集群

下表与后两张嵌套表在 `type` 选中 `kubernetes` 时生效。证书和密钥直接内联，在 JSON 字符串中用 `\n` 表示换行。

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `nodes` | 对象数组 | 必填 | 至少一个节点，见下表 |
| `kubeconfig` | 对象 | 必填 | 受限集群身份，使用内联 CA 与令牌 |
| `ca` | 字符串 | 必填 | 校验网关控制端证书的 CA，PEM 格式 |
| `certificate` | 字符串 | 必填 | 核心访问网关时出示的客户端证书链，PEM 格式 |
| `key` | 字符串 | 必填 | 与客户端证书匹配的 TLS 私钥，PEM 格式 |
| `signingKey` | 字符串 | 必填 | 路由签名用 Ed25519 私钥，PKCS#8 PEM 格式 |

### arena.kubernetes.nodes[] · 每个节点

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `id` | 字符串 | 必填 | 唯一节点标识，最多 48 个小写字母、数字或连字符，首尾不能为连字符 |
| `domain` | 字符串 | 必填 | 动态 HTTP 子域的唯一父域名，不含通配符 |
| `tcpHost` | 字符串 | 必填 | 裸 TCP 入口域名，共用域名时分配互不重叠的端口段 |
| `namespace` | 字符串 | 必填 | 独立命名空间，以 `tide-` 开头，禁止使用 `tide-control` |
| `kubeNode` | 字符串 | 必填 | 唯一调度节点名，使用小写 DNS 标签 |
| `control` | 字符串 | 必填 | 独立 HTTPS 网关控制地址，无路径、尾斜杠或用户信息 |
| `podCIDR` | 字符串 | 必填 | 规范私有 IPv4 网段，各节点互不重叠 |
| `gatewaySource` | 字符串 | 必填 | 独立私有 IPv4 来源地址，不能落入任一 Pod 网段 |
| `targets` | 整数数组 | 必填 | 每个节点填 1 至 64 个容器端口，范围 1024 至 65535。顺序任意，可重复，加载时自动去重并升序排列 |
| `firstPort` | 整数 | 必填 | 对外 TCP 起始端口，至少 1024 |
| `lastPort` | 整数 | 必填 | 对外 TCP 结束端口，不小于起始端口，最大 65535 |
| `slots` | 整数 | 必填 | 1 至 60 个槽位 |
| `poolMiB` | 整数 | 必填 | 实例内存池，320 至 20889 MiB |

### arena.kubernetes.kubeconfig · 集群身份

仅允许一个上下文、一个集群、一个用户。使用内联令牌和 CA 数据，不能引用文件、执行插件、配置代理或跳过 TLS 校验。

| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |
| --- | --- | --- | --- |
| `kind` | 字符串 | 必填 | 固定为 `Config` |
| `apiVersion` | 字符串 | 必填 | 固定为 `v1` |
| `current-context` | 字符串 | 必填 | 与唯一上下文名称相同 |
| `contexts` | 对象数组 | 必填 | 恰好一个上下文 |
| `contexts[].name` | 字符串 | 必填 | 非空上下文名称 |
| `contexts[].context` | 对象 | 必填 | 上下文引用 |
| `contexts[].context.cluster` | 字符串 | 必填 | 与集群名称相同 |
| `contexts[].context.user` | 字符串 | 必填 | 与用户名称相同 |
| `contexts[].context.namespace` | 字符串 | 可选 | 上下文附带的命名空间，调度仍按节点清单指定 |
| `clusters` | 对象数组 | 必填 | 恰好一个集群 |
| `clusters[].name` | 字符串 | 必填 | 非空集群名称 |
| `clusters[].cluster` | 对象 | 必填 | 集群连接信息 |
| `clusters[].cluster.server` | 字符串 | 必填 | Kubernetes API 的 HTTPS 来源，无路径或尾斜杠 |
| `clusters[].cluster.certificate-authority-data` | 字符串 | 必填 | 集群 CA 的 PEM 内容经标准 Base64 编码 |
| `users` | 对象数组 | 必填 | 恰好一个用户 |
| `users[].name` | 字符串 | 必填 | 非空用户名称 |
| `users[].user` | 对象 | 必填 | 最小权限调度身份 |
| `users[].user.token` | 字符串 | 必填 | 至少 20 字节的受限 Bearer 令牌，不能含空格、制表符、换行或空字节 |

## 哪些命令读取配置

| 命令 | 读取范围 |
| --- | --- |
| `migrate` | 使用结构账号应用迁移，不需要回退的 KEK 文件 |
| `serve` | 使用运行账号，核对结构和只读 KEK，按配置启用邮件和靶机 |
| `probe` | 从 `server.addr` 取端口，请求本机 `127.0.0.1` 的 `/healthz`，不连接数据库、SMTP 或集群 |

以上命令都会先核对文件和 JSON 结构。`probe` 只做健康请求，不能代替 `serve` 对凭据与运行配置的校验。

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

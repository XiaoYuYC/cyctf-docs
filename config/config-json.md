# config.json 配置参考

`config.json` 的 **16 个字段全部可选**。镜像内置 `{}`，仅需在自定义文件中填写要调整的参数。数据库迁移、核心服务和健康探针共用这一份只读文件。密钥、口令与 SMTP 账号放在[外部文件](./secrets-and-tls.md)中。

::: warning 站点来源和库名仅通过环境变量设置
使用根目录 Compose 时，在 `.env` 或宿主机环境变量中设置 `TIDE_ORIGIN` 和 `PGDATABASE`。默认值分别为 `https://127.0.0.1:8443` 和 `tide_exercise`，无需手工创建 `.env`。

直接运行核心时，`serve` 和 `migrate` 必须从进程环境获得 `TIDE_ORIGIN`。启用 `TIDE_CONFIG` 时，未设置 `PGDATABASE` 会使用 `tide_live`，显式传入空字符串会报错。核心不会自行加载 `.env`。

升级前请将原有值移到环境变量，并从 JSON 的 `server` 分组删除 `origin`、从 `database` 分组删除 `name`。即使值与环境变量相同，保留任一旧字段也会导致配置解析失败。
:::

## 加载顺序

1. **选择入口**　直接运行时将 `TIDE_CONFIG` 设为配置文件的绝对路径。根目录 Compose 默认通过 `TIDE_CONFIG` 读取核心镜像内的 `/etc/cyctf/config.json`，无需准备宿主机文件。
2. **读取 JSON**　先使用下表的 JSON 默认值，再合并 JSON。必须是单个 UTF-8 对象。未知字段、重复键、`null`、类型错误和尾随内容都会被拒绝。
3. **选择角色与覆盖值**　按子命令选择数据库账号，再读取进程中显式设置的环境变量。环境变量即使是空字符串也优先。例如 `TIDE_SMTP=""` 清空 SMTP 路径，服务改用本机测试邮箱。

文件必须是非空、单链接的普通文件，最大 64 KiB。路径须规范，任何一级都不能是符号链接，文件不可由组或其他用户写入。建议设为 `0444` 并只读挂载。工作目录、附件目录、密钥及外部配置路径使用进程可见的规范绝对路径，不能填写根目录。

::: info 纯环境变量方式
`TIDE_CONFIG` 未设置或为空时，沿用纯环境变量方式，不应用本页列出的 JSON 默认值。此时由调用方选择 `PGUSER` 与 `TIDE_DB_PASSWORD`，例如现有的 `scripts/local` 和 `scripts/lab`。
:::

## 完整示例

以下内容与平台源码仓库根目录的 `config.example.json` 一致，可用于[单文件部署](../guide/quick-start.md)。省略字段或整个分组时使用对应默认值。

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
    "runtimePasswordFile": "/run/tide/runtime",
    "schemaUser": "tide_schema",
    "schemaPasswordFile": "/run/tide/schema"
  },
  "security": {
    "kekFile": "/run/tide/kek"
  },
  "mail": {
    "smtpFile": ""
  },
  "arena": {
    "configFile": ""
  }
}
```

以下按 `serve` 或 `migrate` 选定角色、应用环境变量覆盖后的有效配置判断。**可选（有默认值，不可设空）**表示省略时使用默认值，显式清空会报错。**可选**表示可以省略，也可按表中说明留空或关闭。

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
| `database.sslMode` | 字符串 | 可选 | `disable` | `PGSSLMODE` | 使用 `disable` 关闭数据库 TLS，省略时也采用此值。`""` 和空的 `PGSSLMODE` 均无效。跨主机连接应启用证书和主机名校验 |
| `database.runtimeUser` | 字符串 | 可选（有默认值，不可设空） | `tide_runtime` | `PGUSER` | 服务和其他需要数据库的非迁移命令使用的受限账号 |
| `database.runtimePasswordFile` | 字符串 | 可选（有默认值，不可设空） | `/run/tide/runtime` | `TIDE_DB_PASSWORD` | 运行账号口令文件路径，权限 `0400` |
| `database.schemaUser` | 字符串 | 可选（有默认值，不可设空） | `tide_schema` | `PGUSER` | 仅 `migrate` 默认选用的结构账号 |
| `database.schemaPasswordFile` | 字符串 | 可选（有默认值，不可设空） | `/run/tide/schema` | `TIDE_DB_PASSWORD` | 结构账号口令文件路径，权限 `0400` |

账号和口令文件路径只对当前角色做非空校验。`migrate` 使用 `schemaUser` 和 `schemaPasswordFile`，`serve` 使用 `runtimeUser` 和 `runtimePasswordFile`。`PGUSER` 和 `TIDE_DB_PASSWORD` 分别覆盖所选角色的账号与口令文件路径，实际口令从文件读取。

## security · 主密钥

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `security.kekFile` | 字符串 | 可选（有默认值，不可设空） | `/run/tide/kek` | `TIDE_KEK` | 须位于只读挂载上的 KEK 文件路径。32 字节非零随机密钥，以 64 个十六进制字符存储，文件权限 `0400` |

## mail · 出站邮件

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `mail.smtpFile` | 字符串 | 可选 | `""` | `TIDE_SMTP` | 留空使用本机测试邮箱。配置外部 SMTP 账号数组文件路径时，权限 `0400`。真实发信使用 STARTTLS，见[邮件设置](./secrets-and-tls.md#smtp) |

## arena · 动态题

| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |
| --- | --- | --- | --- | --- | --- |
| `arena.configFile` | 字符串 | 可选 | `""` | `TIDE_ARENA` | 留空仅支持无环境题。启用调度时填写靶机私有运行配置路径，权限 `0400`。含节点、镜像和控制材料路径，详见[独立靶机](./arena.md) |

## 哪些命令读取配置

| 命令 | 读取范围 |
| --- | --- |
| `migrate` | 校验站点配置，使用结构账号应用迁移。要求 KEK 路径有效，但不读取密钥内容 |
| `serve` | 使用受限运行账号，核对结构与只读 KEK，按各自路径加载邮件和靶机配置 |
| `probe` | 从 `server.addr` 取端口，请求本机 `127.0.0.1` 的 `/healthz`，无需站点来源、数据库口令或 SMTP 文件 |

只要指定了配置文件，以上命令都会先做相同的文件与 JSON 结构检查。

## Compose 宿主机参数

自定义访问地址只需设置 `TIDE_ORIGIN` 和 `TIDE_HTTPS_PORT`。Compose 自动创建[五个数据目录](./secrets-and-tls.md#exercise-files)，将站点来源和库名同时传给数据库入口和核心。下表的参数未设置或留空时，根目录 Compose 会提供默认值。

::: warning 端口访问范围
Docker 默认在宿主机所有网络接口发布入口端口。`TIDE_ORIGIN` 用于标识浏览器访问来源，填写回环地址也不会限制端口访问。启动前请配置防火墙或云安全组，公网部署需使用[可信 TLS 证书](./secrets-and-tls.md)。
:::

| 变量 | 是否必填 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | 可选 | 部署目录名 | 标识 Compose 项目，修改它不会改变 `./data/` 的位置 |
| `TIDE_HTTPS_PORT` | 可选 | `8443` | 宿主机发布的端口，映射到 `edge` 容器的 `8443` |
| `TIDE_ORIGIN` | 可选 | `https://127.0.0.1:8443` | 浏览器实际来源，默认随映射端口变化。使用 `http://` 或 `https://`、域名或 IP 及可选端口。IPv6 加方括号。禁止路径、尾斜杠、查询参数和用户信息。仅 HTTPS 启用 Secure Cookie |
| `PGDATABASE` | 可选 | `tide_exercise` | 新建库名。与 `./data/db` 中已创建的库保持一致，修改此值不会重命名库 |

可选的 `.env` 只填写需要的变量，禁止放入口令、私钥或 KEK。变更站点来源后在原目录用 `docker compose down` 和 `docker compose up -d` 重建服务，保留完整的 `./data/`。

## 可选的自定义 config.json

1. 在编排目录创建 `config.json`，从完整示例中选取需要的分组与字段。确认它是单链接普通文件，核心用户 `65531:65532` 可读，建议权限 `0644` 或 `0444`。
2. 在 `docker-compose.yml` 的 `core.volumes` 下取消这一行的注释，保留其他挂载。

   ```yaml
   - ./config.json:/etc/cyctf/config.json:ro
   ```

3. 确认所有指定路径均已挂载给对应服务，再运行 `docker compose up -d --force-recreate core edge`。宿主机文件会替换镜像内的 `{}`。

额外配置 SMTP 或靶机时，向核心单独只读挂载文件，并按实际用途配置网络出口。详见[密钥与邮件](./secrets-and-tls.md)和[部署与回滚](../ops/production.md)。

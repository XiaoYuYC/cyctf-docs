# 快速部署

只用一个 `docker-compose.yml` 在 Linux amd64 主机启动站点。请先安装 Docker Engine 与 Compose v2，并确认已登录腾讯云 CCR、可以拉取项目的私有镜像。

## 1. 下载编排文件

从已获授权的平台源码仓库根目录下载 `docker-compose.yml`，或向部署负责人索取该文件，放入一个独立的空目录。使用固定版本的镜像时，请选择对应标签或提交中的编排文件。

无需克隆仓库、编写 `.env`、复制 `config.json`、运行脚本或手工创建目录。请选择支持 Linux 文件属主和权限的本地文件系统，限制其他用户访问部署目录。已有站点请先阅读[备份与迁移](../ops/backup-recovery.md#compose-data)，避免在空目录中启动新库。

## 2. 启动服务

::: warning 启动或升级前先检查防火墙
Docker 默认在宿主机所有网络接口发布入口端口。即使使用默认的回环访问地址，也要通过防火墙或云安全组限制访问来源。公网部署还需配置[外层 HTTPS 反向代理](../config/secrets-and-tls.md#reverse-proxy)。
:::

在编排文件所在目录执行以下命令。

```bash
docker compose pull
docker compose up -d
```

Compose 会在编排文件旁自动创建 `./data/db`、`./data/keys`、`./data/state` 和 `./data/files`。首次启动时数据库入口设置目录权限，生成[随机口令和 KEK](../config/secrets-and-tls.md#exercise-files)，创建 PostgreSQL 角色并导入空库结构。等待 `docker compose ps` 中三个服务均显示 `healthy`。

| 服务 | 镜像 | 就绪条件 |
| --- | --- | --- |
| `db` | `ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:db` | PostgreSQL 17 开放容器内 TCP 连接，运行账号能读取平台表 |
| `core` | `ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:latest` | 等待数据库健康，再校验结构、权限与密钥，`/core probe` 成功 |
| `edge` | `ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:edge` | 等待核心健康，通过 Nginx `/ready` 检查 |

精简数据库使用 PostgreSQL 17，保留完整 ICU 数据并关闭 LLVM JIT，减小首次拉取量。正式部署的数据库镜像不受影响。

默认只有 `edge` 向宿主机发布端口。默认使用本机测试邮箱和数据库 `tide_exercise`，未配置靶机时只能运行无环境题。

## 3. 验证 HTTP

在宿主机访问 `http://127.0.0.1:8080`。以下命令应返回 HTTP 200，响应包含 `name`、`version` 和 `serverTime`。

```bash
curl -fsS --noproxy '*' http://127.0.0.1:8080/api/v1/platform
```

需要限制邮箱验证码、激活邮件和重置邮件的申请频率时，可在办赛后台「认证与策略」设置[人机验证](../config/captcha.md)。无需外网时可选拼图滑块或工作量证明。

## 自定义站点

公网访问请先配置[宿主机 Nginx 的 TLS、HSTS 和 SSE 转发](../config/secrets-and-tls.md#reverse-proxy)。使用默认端口和库名时，`.env` 中只需写 `TIDE_ORIGIN=https://ctf.example.org`。也可复制 `.env.example` 或设置环境变量。下面列出三项常用设置。

```dotenv
TIDE_PORT=8080
TIDE_ORIGIN=https://ctf.example.org
PGDATABASE=tide_exercise
```

- `TIDE_PORT` 是宿主机 HTTP 端口。`edge` 始终监听 HTTP `8080`，外层代理默认回源到 `http://127.0.0.1:8080`。
- `TIDE_ORIGIN` 填浏览器看到的来源，含协议、域名或 IP 及非默认端口，不带路径或尾斜杠。省略时默认使用 `http://127.0.0.1` 加宿主机端口。指定 HTTPS 来源后核心校验相应的 Host 和 Origin，启用 Secure Cookie，邮件链接也使用 HTTPS。
- `PGDATABASE` 仅在首次建库前自选。已有站点请保持原库名。`.env` 禁止保存口令、KEK、访问令牌或私钥。

从内置 HTTPS 的旧部署升级时，请先停机备份，更新编排文件与镜像，保留四个数据目录。原证书不再挂载，也不会自动删除。改完来源或端口后重建服务，再验证实际外部地址。

### 可选的核心配置

镜像内置 `{}`，默认不需要配置文件。需要真实邮件或动态题时，给 `core` 增加一份只读 `config.json`。从[精简版和完整版示例](../config/config-json.md)中选取 `mail.accounts` 或 `arena`。单机 Docker 还需主动授权核心连接 Engine。

1. 在编排目录创建文件，确认核心用户 `65531:65532` 可读，建议权限 `0400`。不要将实际配置写入仓库或镜像。
2. 取消 `core.volumes` 下 `./config.json:/etc/cyctf/config.json:ro` 的注释，保留原有 `./data/` 挂载。
3. 首次部署按上文启动。已启动时执行 `docker compose up -d --force-recreate core edge`，再核对健康状态。

动态题由 `arena.type` 选择驱动。默认关闭。单机试解只需在 `arena` 下设置 `type` 为 `docker` 和 `publicHost`，再使用受限 Socket Proxy 或显式挂载本机 Socket。根目录 Compose 默认没有此权限。在后台填写镜像地址和容器端口，缺少镜像时按需拉取。建议用仓库 manifest 摘要固定版本，确认目标节点可用、旧实例全部释放后，检查 `publicHost`，将 `arena.type` 改为 `kubernetes` 并重建核心。集群自动汇总容量，以 NodePort 发布端点。见[操作步骤与风险](../config/arena.md)。

内置数据库建议留空两个口令和 KEK，复用自动生成的凭据。升级时从旧 JSON 删除站点来源、库名和所有 `*File` 字段，核对原数据库口令及 KEK。只读挂载检查、邮件默认限额和凭据保管方式见[密钥与邮件](../config/secrets-and-tls.md)。

## 4. 可选的演示赛

仅在回环来源、未启用真实 SMTP 或靶机调度的空库中执行一次。

```bash
docker compose exec -T core /core demo
```

合成账号保存在宿主机 `./data/state/demo.json`，对应核心容器的 `/var/lib/tide/demo.json`。请在私有环境使用，不要将内容发到共享终端或提交至仓库。需要直接在宿主机上调试时，可选择[本地开发流程](./local-dev.md)。

## 停止与重建

在原编排目录执行以下命令，重建的容器会复用 `./data/` 中的数据库、口令、KEK、运行状态和附件。

```bash
docker compose down
docker compose up -d
```

::: warning 每个站点使用独立目录
`docker compose down` 会保留宿主机上的 `./data/`。改变 `COMPOSE_PROJECT_NAME` 不会切换数据目录，禁止两个项目同时使用同一份数据库。搬迁站点时先停机，连同编排文件一起保留完整的 `./data/`。
:::

| 现象 | 处理方式 |
| --- | --- |
| 拉取失败 | 核对 CCR 登录状态、镜像读取权限和网络连通性 |
| 数据库无法就绪 | 查看 `docker compose logs --tail=30 db`。核对四个目录的属主、权限和来源。凭据不配套时恢复同一环境的完整备份，不要重新生成 KEK |
| 核心无法就绪 | 查看 `docker compose logs --tail=30 core`，检查镜像版本是否配套、自定义配置是否可读、数据库名与角色是否正确、KEK 是否只读挂载 |
| 入口打不开 | 检查宿主机端口和 `TIDE_ORIGIN`，确认回源采用 HTTP，代理透传原始 Host 和 Origin |

正式比赛请使用[生产部署](../ops/production.md)和独立的正式凭据。不得将演练入口直接暴露到公网。

## 维护者构建与发布

::: details 可选：从源码构建镜像
在平台源码仓库根目录执行下列命令。使用本地构建结果时直接运行 `docker compose up -d`，避免拉取远端同名镜像覆盖本地版本。

```bash
docker build -t ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:latest .
docker build --target edge -t ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:edge .
docker build --target db -t ccr.ccs.tencentyun.com/xiaoyuyc/cyctf:db .
```
:::

### GitHub Actions 自动构建并推送镜像至腾讯云 CCR

平台源码仓库的维护者可在 **Settings → Secrets and variables → Actions → Secrets** 设置 `CCR_USERNAME` 和 `CCR_PASSWORD`，使用对目标私有仓库有推送权限的 CCR 登录账号和密码。工作流默认并行构建 `linux/amd64` 的核心、入口和数据库镜像。

- **自动发布**　推送 `v*` 标签。例如 `v1.0.0` 生成 `v1.0.0`、`edge-v1.0.0`、`db-v1.0.0`，并更新默认标签 `latest`、`edge`、`db`。含短横线的预发布标签不更新默认标签。
- **手动发布**　在 **Actions → 发布镜像至腾讯云 CCR → Run workflow** 选择版本。`push_latest` 默认开启。若只想试用新构建，可关闭它并填写 `custom_tag`。

完整发布保留 `sha-<提交前7位>`、`edge-sha-<提交前7位>` 和 `db-sha-<提交前7位>`。更新默认标签时，工作流还会验证 HTTP 冷启、重启复用、HTTPS 来源经 HTTP 回源和自定义端口与库名。若通过仓库变量 `CCR_REGISTRY`、`CCR_NAMESPACE` 或 `CCR_REPO` 更改了发布地址，请同步调整 Compose 的镜像引用。

# 生产部署与回滚

正式站点需要独立数据库、受控网络、可信 HTTPS 证书和已核对摘要的镜像。根据[配置参考](../config/config-json.md)明确站点来源、可用的恢复点和运行窗口。根目录 Compose 便于快速启动，生产部署还应落实下列隔离、归档与回滚措施。

## 部署拓扑

| 位置 | 对外服务 | 限制 |
| --- | --- | --- |
| 核心机 | 宿主机 Nginx 提供主站 HTTPS，转发 API、SSE 和附件至 HTTP 入口 | 数据库只在内部网络可见，核心使用独立受限的发信和调度链路 |
| 独立靶机 | 题目专用主机名与 NodePort 端口池 | 集群 API 仅接受授权管理链路，不对公众开放 |

按实际题单测量内存、磁盘、CPU 和出口，确定[可同时运行的实例数](../config/arena.md)。无环境题无需部署靶机。

若前期使用单机 Docker，先禁止新申请并回收全部旧实例。在题目版本中使用同一仓库 manifest 引用，确认节点可拉取或已缓存，预先填好 `arena.kubernetes`。按[切换流程](../config/arena.md)修改 `arena.type` 并重启 `core`。检查旧容量记录已清除，新容量与可调度节点一致，试解、计分和 Service 创建与删除均正常。对外开放前撤销 Socket 或代理权限，确认单机端口不再开放。

## 建站前核对

1. **数据库**　为本次站点建独立库，数据库账号、结构账号与运行账号分开。完成一次同版本的[独立恢复对账](./backup-recovery.md)。
2. **入口**　主站域名与 `arena.publicHost` 分离。由[外层 Nginx](../config/secrets-and-tls.md#reverse-proxy)在 443 终结 TLS、添加 HSTS 并关闭 SSE 缓冲。向 `http://127.0.0.1:8080` 回源时保留原始 Host 和 Origin，限制外部直接访问回源端口。核对完整证书链、`TIDE_ORIGIN` 和 Nginx 的 `server_name`。
3. **附件**　保留 `X-Accel-Redirect`、入口只读挂载的附件目录、内部下载路由和独立的全站与单账号限额。按实测出口核算预算。例如 4 路、每路 196608 字节/秒，合计约 6.29 Mbps，在 10 Mbps 出口下低于 70% 的预算线。
4. **邮件**　按[邮件账号配置](../config/secrets-and-tls.md#smtp)选择 465 隐式 TLS 或 587 STARTTLS。核对服务端证书和认证方式，配置共享上限和受限的投递链路，实际确认发件人显示名称和邮件送达。
5. **题目**　审核镜像来源、不可变摘要、端口与限额。逐题验证试解、启动、访问、排队、换版、到期与回收，留存实际资源读数。
6. **容器**　核对非 root 用户、只读根文件系统、丢弃全部能力和禁止提权。不得向业务容器挂载宿主机 Docker 套接字。确认持久卷、加密归档和告警可用。

## 准备运行配置

只通过环境变量设置 `TIDE_ORIGIN` 和 `PGDATABASE`。前者使用站点实际的 HTTPS 来源，后者使用目标库名。迁移与服务进程应连接同一个库。使用根目录 Compose 时可以在 `.env` 中提供这两项。

采用 JSON 时，给核心挂载[单份只读配置](../config/config-json.md)。需要发信时填写 `mail.accounts`，对外动态题推荐 `arena.type` 使用 `kubernetes`，在后台按题目填写审核后的镜像地址与服务端口，将对外主机名写入 `arena.publicHost`，在 `arena.kubernetes` 填写 `server`、`ca`、`token`。站点证书只由宿主机反向代理使用。预先验证防火墙能够独立关闭 NodePort 访问，核心或 API 失联时 Service 可能继续存在。

运行账号口令和 KEK 可内联，也可使用默认只读凭据挂载。配置中的口令必须与数据库一致。独立迁移任务使用 `database.schemaPassword` 时，只在迁移期间提供该值，常驻服务配置应将其移除。不要把敏感材料放在镜像、环境变量或版本库中。

需要持续归档时，使用源码中的 `deploy/compose.yaml` 和配套 PostgreSQL 镜像准备加固部署。按站点情况设置入口、外部凭据、备份存储及网络出口。上线前确认备份可恢复，核心能核对数据库迁移摘要和受限角色权限。

## 启动与开放报名

三服务编排按数据库、核心、入口的顺序启动。若使用带独立升级任务的站点计划，先确认该任务成功，再启动核心。检查 `/core probe`、HTTP 回源和对外 HTTPS，确认浏览器收到 Secure Cookie，邮件链接使用正确域名。只在新空库使用 `bootstrap` 建立首位管理员，操作文件中的邮箱和口令仅由管理员私下提供。

核对 `GET /api/v1/platform` 的名称、版本和服务时间、报名登录、收件、下载和动态题的实际可用性。确认比赛规则、人员和联系方式后再开放报名。

## 已有 Compose 站点升级数据库

**新建空库无需手动操作。** 升级已有站点时，先暂停外部访问、停止写入并做可恢复的整站备份。已有数据目录不会再次运行空库初始化。以下命令适用于根目录 Compose 自带的数据库和角色。在原部署目录执行，沿用原 `.env`、库名、KEK 和整套 `data/`。外部数据库请使用自己的结构账号与独立迁移任务。

```bash
(
  set -eu
  test -f ./data/db/roles/schema
  docker compose pull
  docker compose stop edge core
  docker compose up -d --wait db
  docker compose run --rm --no-deps -T --user 70:70 \
    -v "$PWD/data/db/roles/schema:/schema-password:ro" \
    -e TIDE_CONFIG= -e TIDE_DB_PASSWORD=/schema-password \
    -e TIDE_ADDR=0.0.0.0:8080 -e TIDE_HOME=/var/lib/tide \
    -e TIDE_FILES=/srv/files -e TIDE_KEK=/run/tide/kek \
    -e PGHOST=db -e PGUSER=tide_schema -e PGSSLMODE=disable core migrate
  docker compose up -d --wait
)
```

只有一次性迁移容器使用结构账号。它按口令文件的属主运行，跳过自定义站点配置，迁移不读取 KEK。常驻核心仍使用 `tide_runtime`。任何一步失败都应先核对库名、角色、目录和镜像版本，勿删除数据目录。回滚时用升级前的镜像和同一恢复点的数据，不能直接用旧核心打开已升级的数据库。

## 开放注册前验证

在办赛后台「认证与策略」选择[人机验证](../config/captcha.md)。外网受限时优先选内置拼图或工作量证明。使用外部服务时核对站点公钥、域名和浏览器脚本加载情况，保留管理员会话，另开浏览器试发邮件和登录。将数据库和对应的 KEK 一并纳入备份范围，分开保管。

## 回滚决策

1. 暂停比赛和入口，停止写入。保留故障时间、最后接收序号、待判数量、程序与结构摘要以及审计记录。撤销失效授权，确认动态实例回收。
2. **结构与数据兼容**时，在原写者停止后才可切回仍获批准的程序，并同步核对运行配置和密钥版本。
3. **结构不兼容或数据有疑点**时，在新的隔离位置恢复同一切点的数据库、附件和配置。应用最新的清场与撤权记录，禁止删除迁移记录或向原库强制降级。
4. 对账后启动唯一写者，核对原回执、判分、封榜可见范围、HTTPS、邮件和题目访问。没有可信恢复点时保持停服。

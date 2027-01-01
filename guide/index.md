# 概述与架构

创宇 CTF 用于自托管一场线上 Jeopardy 解题赛。选手报名并通过审核后，在工作台解题、提交答案、查看回执。主办方在同一站点管理题目、赛程、判题、封榜和赛后争议。

第一次体验可直接[启动本机 HTTP 站点](./quick-start.md)。开发者可用[源码开发环境](./local-dev.md)查看合成赛事。两条路径都可以在没有公网域名、真实邮箱和靶机集群的情况下启动。

## 选择赛制与能力

个人赛以选手为参赛单位，团队赛以队伍为参赛单位。两者都按岗位授权，并依照同一套试解、复核、争议处理和收卷规则办赛。

| 需求 | 配置 |
| --- | --- |
| 真实发信 | 在「出站邮件设置」添加账号并试投。清空后使用本机测试邮箱 |
| 动态题实例 | 在「动态题靶机设置」选择单机 Docker 试解或独立 Kubernetes。默认关闭 |
| HTTPS 会话 | 将 `TIDE_ORIGIN` 设为浏览器实际访问的 HTTPS 来源，核心自动设置 Secure Cookie |
| 附件分流 | `server.accel` 开启时由 Nginx 接管下载，关闭时由核心直传 |

有关后台认证与策略的字段，详见[运行设置](../config/config-json.md#runtime-settings)。邮件和靶机可以分别启用。

## 请求经过哪里

主站与题目使用不同入口。登录、提交和榜单只走主站。下图展示正式对外赛推荐的独立 k3s 架构，选手直连题目的 NodePort。[单机 Docker 试解](../config/arena.md)则直接使用宿主机端口。

```mermaid
flowchart TB
    user["选手与管理端"]
    subgraph trusted["可信核心侧"]
        proxy["宿主机 Nginx · TLS 与 HSTS"]
        edge["edge · HTTP 入口"]
        core["Go 核心 · API 与判题"]
        db[("PostgreSQL 17")]
        files[("共享附件目录")]
        backup["加密全备与 WAL 归档"]
        edge -->|"API / SSE"| core
        core -->|"单写者定序"| db
        core -->|"登记与写入"| files
        edge -->|"授权后只读"| files
        db --> backup
    end
    subgraph arena["独立靶机侧"]
        ports["NodePort Service"]
        cluster["k3s · Calico · gVisor"]
        ports -->|"就绪的题目 Pod"| cluster
    end
    user -->|"主站 HTTPS"| proxy
    proxy -->|"HTTP / SSE"| edge
    user -->|"题目 HTTP / TCP"| ports
    core -.->|"创建或删除 Service"| ports
    core -.->|"受限调度身份"| cluster
```

- **核心侧**　`cmd/core` 维护身份、资格、赛程和提交顺序。PostgreSQL 保存权威事实。[外层代理](../config/secrets-and-tls.md#reverse-proxy)终结 TLS，`edge` 收到核心的 `X-Accel-Redirect` 后按并发和带宽预算读取附件。
- **靶机侧**　k3s 原生调度，Calico 阻断题目出站，默认通过 gVisor 隔离。核心只发起调度和控制操作，不运行题目容器，也不中转选手的题目流量。
- **备份路径**　生产环境单独配置 `cmd/backup` 和 WAL 归档。快速部署只启用数据库、核心和入口。

## 从报名到收卷

1. **准备**　创建个人赛或团队赛，设置资格、赛程和工作人员。工作人员不能同时参加本场比赛。
2. **出题**　选定[判题规则](../ops/dynamic-flags.md)，核对附件和试解结果。动态题另需[靶机与批准的镜像](../config/arena.md)。
3. **开赛**　按人或按队计算次数、资格与排名。正式受理后以服务端回执为准，断线先查原请求号。
4. **收卷**　核对待判与争议处理情况，确认封榜范围、成绩和归档材料。生产站点先完成[恢复演练](../ops/backup-recovery.md)，再安排数据清理。

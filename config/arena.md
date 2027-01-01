# 靶机驱动与网关

`arena.type` 决定调度方式。题目镜像白名单放在 `arena.images`，两种驱动共用。个人赛、团队赛、试解权限和判题规则保持一致。

| `arena.type` | 适用场景 | 题目入口 |
| --- | --- | --- |
| `""` 或省略 | 只开无环境题 | 不连接 Docker 或 Kubernetes |
| `docker` | 受控单机搭建、试解可信模板 | HTTP 和裸 TCP 各占用一个独立宿主机端口 |
| `kubernetes` | 正式对外赛推荐 | 独立 k3s 节点，HTTP 签名票据及网关 TCP 端口 |

## 单机 Docker 试解

::: warning 仅在受控主机主动启用
直接挂载 Docker Socket 相当于授予核心宿主机高权限。端口对可达的客户端开放，HTTP 明文且没有网关票据。优先使用本机回环和可信镜像。远程试解需限制来源，使用与主站隔离的域名，避免共享主站 Cookie 或继承 HSTS。不要对公网开放 Docker API。
:::

1. 选定独占的端口段，避开站点、系统服务和其他站点用端口。预先将已审核镜像导入 Linux Docker Engine，需支持 API `v1.44`。驱动只检查本地镜像，不自动拉取。用 `docker image inspect --format '{{json .RepoDigests}}' 镜像名` 检查仓库摘要。
2. 在[只读配置](./config-json.md)填入以下结构，并替换示例镜像。这里用全零摘要表示占位，不能直接运行。题库的 `imageDigest` 仅填写 `sha256:` 后的 64 位。服务协议和容器端口、内存、并发及 Flag 规则在后台配置。
3. 在 `core.volumes` 启用 `./config.json:/etc/cyctf/config.json:ro`。根据下文选择一种授权方式，再执行 `docker compose up -d --force-recreate core edge`。数据库保持原样。

```json
{
  "arena": {
    "type": "docker",
    "images": ["registry.example.invalid/training/web@sha256:0000000000000000000000000000000000000000000000000000000000000000"],
    "docker": {
      "publicHost": "127.0.0.1",
      "firstPort": 24000,
      "lastPort": 24031,
      "targets": [8080, 9000],
      "slots": 4,
      "poolMiB": 1280
    }
  }
}
```

**方式一，受限代理。** 将 `arena.docker.socket` 设为仅核心可达的 `http://socket-proxy:2375`。按策略限制网络查询与创建、本地镜像检查、受管容器列表、检查、创建、启动、停止和删除。禁用通用转发、拉取、构建、执行命令和宿主挂载。允许创建容器的代理还须检查请求体。关闭请求和响应正文日志，保护动态值。不要给核心额外挂载 Socket。

**方式二，直连本机 Socket。** 仅限接受单机风险的管理员。取消根目录编排中 `core.group_add` 和 `core.volumes` 下 Socket 挂载这两行注释。在部署目录的 `.env` 设置 `DOCKER_GID` 为下列命令输出的数字。保持核心非 root，不要放宽宿主 Socket 的权限。

```bash
stat -c '%g' /var/run/docker.sock
```

默认使用独占桥 `cyctf-challenges`，禁用容器间通信（`enable_icc=false`），题目不加入业务网络。ICC 不能阻断所有出站、回连宿主机及经已发布端口绕行的流量。请在宿主机另行隔离出站、管理面和站点网络。不要把平台服务或其他容器接入题目桥。

题目容器以 `65532:65532` 运行，根文件系统只读，丢弃全部能力，禁止提权。`/tmp` 使用 16 MiB、`noexec,nosuid,nodev` 的内存盘。每实例 0.5 CPU、64 个进程、256 或 512 MiB 内存，不使用额外交换空间。可选 `runsc` 需要主机提前注册。动态值通过 `CYCTF_FLAG` 注入，请勿输出容器检查原文。

在后台启动试解。直连 HTTP 返回 `direct: true`，浏览器直接打开如 `http://127.0.0.1:24000` 的地址，TCP 返回主机与端口。回环地址只能在 Docker 主机本地访问。其他主机名或非回环 IP 会在宿主机的通配地址上发布，请限制端口可达性。暂停会停止容器，恢复会重新启动，内存和 `/tmp` 的内容会丢失。核心异常退出可能留下已发布的端口，须人工检查。销毁确认后才会复用端口。

## 赛前切换到 Kubernetes

1. **提前固定同一镜像。** 单机阶段就在 `arena.images` 使用私有仓库的 manifest 引用，按同一摘要预载到 k3s 每个目标节点。仅供本机试验的镜像 ID 与仓库 manifest 摘要不能互换。
2. **准备独立集群。** 按下文预先填好同一份 `config.json` 中的 `arena.kubernetes`。核对各题目标端口、容量、集群权限和网关。未选中的分组不连接控制面。
3. **回收再切换。** 停止新申请，结束试解、撤回排队，确认旧实例已释放。只将 `arena.type` 从 `docker` 改为 `kubernetes`，在原部署目录执行 `docker compose restart core`。单文件只读挂载需确保容器读到更新后的文件。若编辑器原子替换了文件，执行 `docker compose up -d --force-recreate core edge`。
4. **复核与收权。** 旧节点无未释放实例后会从容量表移除。确认新节点健康、HTTP 走 `/_ctf/open`、TCP 可用、能正常判题与回收。开赛前撤销 Docker 代理访问。使用直连时同时取消 Socket 挂载和附加组并重建服务，关闭旧端口段。
5. **回退。** 若有旧实例未回收，核心会拒绝切换。恢复原驱动及其权限，完成回收后重试。若需从集群回到单机，也要先清空集群实例。保持原库、KEK 和 `./data/` 不变。赛事、题库、镜像摘要与 Flag 规则无需重建，运行中容器及其内存状态不跨驱动搬迁。

## Kubernetes 组件与权限

| 组件 | 可以做什么 | 需要隔离的资源 |
| --- | --- | --- |
| 核心 | 使用受限调度身份向 k3s 创建、核对和回收实例，签发限时路由 | 核心机不加入靶机集群，不运行题目镜像 |
| 靶机 | k3s 管理工作负载，Calico 执行网络策略，gVisor 提供运行时隔离 | 禁止实例间通信、回连核心、任意出站和宿主资源访问 |
| 网关 | 用双向 TLS 验证控制链路，接收签名路由并转发 HTTP 或裸 TCP | 不保存 kubeconfig、集群服务账号、题目答案或业务数据库凭据 |

网关仍需要自己的 TLS 身份和路由验证材料。“零凭据”指不向网关授予业务库和集群权限。管理链路不对公网开放。

## 准备题目镜像

可从平台源码仓库根目录执行 `git submodule update --init -- templates`，或独立克隆[公开模板](https://github.com/XiaoYuYC/cyctf-challenge-templates)到 `templates/` 目录。模板与平台分开构建，`templates/` 不进入平台镜像或核心离线包。任选一个题目目录，连同 `.dockerignore` 复制到私有出题环境即可单独构建。题目目录内的 `docker-compose.yml` 仅用于本地演练。

- HTTP 模板监听 `8080`，裸 TCP 模板监听 `9000`。将对应端口加入目标节点的 `targets`，在后台填写同一协议和目标端口。首个端口必须接受只连接即断开的 `tcpSocket` 探针。
- 构建 `linux/amd64` 镜像，按审核后的完整引用预载到每台目标节点。Kubernetes 使用 `imagePullPolicy: Never`。镜像的默认入口必须能独立启动，不能依赖 Compose 覆盖命令、挂载额外文件或联网下载依赖。
- 在目标 gVisor 环境复验 `65532:65532` 非 root、只读根、仅 `/tmp` 可写且上限 16 MiB、无出站和 256 或 512 MiB 内存档位。镜像更新后，同步核对节点清单、缓存与[后台题目版本](../ops/dynamic-flags.md)。

## 节点清单

平台源码仓库的 `deploy/arena/inventory.example.json` 包含 `nodes` 和 `images`。模板中的保留域名和占位摘要只供阅读，不能直接用于正式题目。

| `nodes` 中的字段 | 用途 |
| --- | --- |
| `id`、`namespace`、`kubeNode` | 节点身份、专用命名空间与实际调度节点名 |
| `control` | 网关 HTTPS 控制地址，限定在授权管理网络 |
| `domain`、`tcpHost` | 动态 HTTP 子域的父域与独立 TCP 主机名 |
| `podCIDR`、`gatewaySource` | 工作负载 IPv4 网段与允许访问题目端口的网关来源 |
| `targets` | 允许转发到的容器业务端口，区别于对外分配的 TCP 端口 |
| `firstPort`、`lastPort` | TCP 对外端口范围，含首尾端口 |
| `slots`、`poolMiB` | 可调度槽位与实例内存池，不包含操作系统、k3s 和网关的预留资源 |

`arena.images` 只列经过授权和审核的镜像引用，格式为仓库路径加 `@sha256:` 和 64 位小写十六进制 manifest 摘要。题目字段 `imageDigest` 只填摘要部分。核对每台目标节点上的缓存、摘要和实际运行用户，禁止把答案、凭据或站点私钥写进镜像。

## 从清单到运行配置

1. 使用 `scripts/build go` 生成核心程序。将 `INVENTORY` 指向仓库外已核实的非秘密清单。
2. 在可信终端运行以下命令，查看节点容量与待审核的资源声明。`arena-plan` 只读标准输入并输出声明，不会连接集群或应用变更。
3. 在靶机侧核实 RuntimeClass、准入规则、命名空间配额、最小权限和网络策略。缺少 gVisor 或策略未生效时暂停调度。

```bash
python3 -IB scripts/capacity.py plan --tcp-ports 1 < "$INVENTORY"
bin/core arena-plan < "$INVENTORY"
```

将清单中的 `nodes` 写入 `arena.kubernetes.nodes`，`images` 写入共用的 `arena.images`。下列控制字段均位于 `arena.kubernetes`。上述清单只供规划与审核，核心运行时无需挂载清单文件。按[配置字段表](./config-json.md)补齐以下内容。

- `kubeconfig` 为内联 JSON 对象，包含一个上下文、一个集群和一个最小权限用户。集群 `certificate-authority-data` 使用 Base64 编码的 CA 证书，用户使用受限令牌。禁止引入本地文件、插件和代理。
- `ca` 是网关控制端的 CA，`certificate` 和 `key` 是核心发起双向 TLS 连接的客户端证书链与匹配私钥。控制通道使用 TLS 1.3。
- `signingKey` 使用独立的 Ed25519 签名私钥，编码为 PKCS#8 PEM。四个 PEM 字段都直接填写文本，在 JSON 字符串内用 `\n` 表示换行。不要给网关或题目容器挂载这份配置。

按实际容量准备独立靶机。变更节点或镜像后更新调度配置及策略，逐题重验试解、资源占用与回收。Nginx 加载主页面时通过不携带浏览器凭据的内部请求获取核心的内容安全策略（CSP）。核心只在本站之外增加已配置的 HTTPS 网关域名后缀。自备反向代理时须保留该策略。

## 估算槽位与内存

实例内存 `M` 可取 256 或 512 MiB。先计算每类资源可以支持的实例数，再取最小值。

| 约束 | 单台空节点的上限 |
| --- | --- |
| 槽位 | `floor(slots / (M / 256))` |
| 内存 | `floor(poolMiB / (M + 64))`，每实例预留 64 MiB 运行时开销 |
| 端口 | `floor((lastPort - firstPort + 1) / 每实例独占端口数)`，Docker 统计全部服务，Kubernetes 仅统计 TCP，纯网关 HTTP 忽略此项 |

以仓库示例的 4 槽、1408 MiB 池、24000 至 24031 端口为例，每个实例独占一个 TCP 端口时，256 MiB 档最多 4 个，512 MiB 档最多 2 个。两档共享资源，不能将上限相加。生产规格还取决于 CPU、磁盘、网关带宽和实际镜像峰值。

## Kubernetes 开放与回收

- **启动**　按非 root、只读根、丢弃全部能力、不挂载服务令牌的条件运行。核对节点、Pod 身份、就绪状态和唯一有效的工作负载地址后才开放路由。
- **使用**　个人按人、团队按队共享配额和有效期。团队成员都能查看、启动和续期，只有启动人或队长能重置和销毁。首次可访问时起租。
- **排队**　名额不足时按赛事规则排队。排队不占节点运行资源。报名上限与实例并发上限分别设置，实际分配还受节点槽位和内存池约束。
- **撤销**　控制链路正常时，暂停、到期和收卷应在 2 秒内关闭相应授权。持续失联时依赖短租约到期，须单独核对最后签发时刻和实际关闭时刻。
- **回收**　先撤销访问，再核对实例和受保护引用均已删除。确认回收后才释放名额，状态不明的资源不能计为空闲。

# 靶机驱动与直连端口

`arena.type` 决定调度方式。镜像、端口和资源要求跟随后台的题目版本保存。个人赛、团队赛、试解权限和判题规则保持一致。

| `arena.type` | 适用场景 | 题目入口 |
| --- | --- | --- |
| `""` 或省略 | 只开无环境题 | 不连接 Docker 或 Kubernetes |
| `docker` | 受控单机搭建、试解可信模板 | HTTP 和裸 TCP 各占用一个独立宿主机端口 |
| `kubernetes` | 正式对外赛推荐 | 独立 k3s 集群，使用 NodePort Service 直连 HTTP 与 TCP |

## 后台配置镜像与端口

在「题库入库」或「本场临时题」中选择动态环境。无环境题不填镜像和端口。

| 后台字段 | 设置 |
| --- | --- |
| `image` | 填完整镜像引用，最长 512 个字符。例如 `repo:tag`、`team/repo:tag`、`registry.example.org:5000/team/web:v1`。支持 `repo@sha256:摘要` 和 `repo:tag@sha256:摘要`，摘要为 64 位小写十六进制。不要填协议前缀、凭据、空白或单独的摘要 |
| `ports` | 每题 1 至 8 项，协议选 `http` 或 `tcp`，容器目标端口为 1 至 65535 的整数，端口不能重复。第一个端口用于就绪检查 |

容器可配置 22、80、443、8080 等端口。非 root 进程监听低端口依赖运行环境允许非特权端口绑定。若不支持，请改用高端口并同步修改题目服务和探针。`firstPort` 和 `lastPort` 仍限定宿主机对外端口池。

驱动优先复用本地镜像。Docker 在找不到仓库引用时自动拉取，再核对镜像 ID 和配置。仅 Docker 允许用完整 `sha256:` 本机 ID 试解，缺失时不会拉取。Kubernetes 使用 `IfNotPresent`。私有仓库需要目标运行环境具备拉取权限，或提前按完整引用预载。平台不会把管理员终端的登录凭据交给引擎。请限制出题权限、核实镜像来源，正式赛推荐按 manifest 摘要固定版本，避免同一标签在不同节点命中不同缓存。

## 单机 Docker 试解

::: warning 仅在受控主机主动启用
直接挂载 Docker Socket 相当于授予核心宿主机高权限。端口对可达的客户端开放，HTTP 使用明文传输。优先使用本机回环和可信镜像。远程试解需限制来源，使用与主站隔离的域名，避免共享主站 Cookie 或继承 HSTS。不要对公网开放 Docker API。
:::

1. 准备支持 API `v1.44` 的 Linux Docker Engine。选定独占的端口段，避开站点、系统服务和其他站点用端口。
2. 在[只读配置](./config-json.md)中填入以下结构。服务协议、容器端口、镜像、内存、并发及 Flag 规则在后台配置。
3. 在 `core.volumes` 启用 `./config.json:/etc/cyctf/config.json:ro`。根据下文选择一种授权方式，再执行 `docker compose up -d --force-recreate core edge`。数据库保持原样。

```json
{
  "arena": {
    "type": "docker",
    "publicHost": "127.0.0.1"
  }
}
```

**方式一，受限代理。** 将 `arena.docker.socket` 设为仅核心可达的 `http://socket-proxy:2375`。自动容量需要允许 `GET /info`。按策略限制网络查询与创建、本地镜像检查、受管容器列表、检查、创建、启动、停止和删除。按需拉取需允许 `POST /images/create`，仅接受 `fromImage` 指定的镜像，禁止导入任意地址或上传数据。禁用通用转发、构建、执行命令和宿主挂载。允许创建容器的代理还须检查请求体。关闭请求和响应正文日志，保护动态值。不要给核心额外挂载 Socket。

**方式二，直连本机 Socket。** 仅限接受单机风险的管理员。取消根目录编排中 `core.group_add` 和 `core.volumes` 下 Socket 挂载这两行注释。在部署目录的 `.env` 设置 `DOCKER_GID` 为下列命令输出的数字。保持核心非 root，不要放宽宿主 Socket 的权限。

```bash
stat -c '%g' /var/run/docker.sock
```

默认使用独占桥 `cyctf-challenges`，禁用容器间通信（`enable_icc=false`），题目不加入业务网络。ICC 不能阻断所有出站、回连宿主机及经已发布端口绕行的流量。请在宿主机另行隔离出站、管理面和站点网络。不要把平台服务或其他容器接入题目桥。

题目容器以 `65532:65532` 运行，根文件系统只读，丢弃全部能力，禁止提权。`/tmp` 使用 16 MiB、`noexec,nosuid,nodev` 的内存盘。每实例 0.5 CPU、64 个进程、256 或 512 MiB 内存，不使用额外交换空间。可选 `runsc` 需要主机提前注册。动态值通过 `CYCTF_FLAG` 注入，请勿输出容器检查原文。

在后台启动试解。HTTP 返回 `http://127.0.0.1:24000` 这样的地址，TCP 返回 `127.0.0.1:24001`。两个端点都会标记 `direct: true`。暂停会停止容器，恢复时重新启动，容器内存中的进度可能丢失。

## 独立 k3s 与 NodePort

正式对外赛建议使用独立 k3s 集群、Calico 和 gVisor。核心机留在集群外，只通过受限的 Kubernetes API 管理工作负载。选手访问 `publicHost` 及分配的端口，数据不经过核心。HTTP 为明文直连，端口本身没有身份认证。请使用独立于主站的域名，限制可访问这些端口的客户端，核查所有节点的入站规则。

### 准备集群

1. 在独立节点部署支持 ValidatingAdmissionPolicy 的 Kubernetes，启用 Calico NetworkPolicy。给不应运行题目的节点添加 `NoSchedule` 或 `NoExecute` 污点。不要给核心机或控制面开放题目端口。
2. 让 `publicHost` 指向可达的节点地址或透传 TCP 的四层入口。为调度器保留专用端口段，默认 `30000–32767`。避免其他 Service 抢占该范围。不要把相同地址部署在主站 Cookie 的作用域内。
3. 在所有可调度节点注册 `runsc`，使用默认 `tide-runsc`。如使用自定义 RuntimeClass，核对集群中的处理器与生成声明。普通 k3s/k3d 测试可写 `"runtimeClass": ""`，此时计划不创建 RuntimeClass，Pod 采用节点默认运行时。不要把该测试配置用于不可信题目。
4. 从平台源码仓库的 `deploy/arena/inventory.example.json` 准备无凭据计划。它和配置中的 `arena` 对象结构相同。选定 `type`、`publicHost` 和 `kubernetes.server`，按需调整命名空间、端口范围和运行时。首次生成计划可同时省略 `ca` 和 `token`。

```bash
bin/core arena-plan < deploy/arena/inventory.example.json
```

先审阅输出，再由集群管理员在目标集群应用资源。示例使用保留域名，需替换成实际地址。不要把管理凭据放进计划。调度账号为 `tide-control` 中的 `tide-scheduler`，只授予集群级 `nodes` 的 `get/list` 和题目命名空间内必要操作。它不能读取或列出 Secret，不能进入容器、读取日志或编辑网络策略。

### 配置核心与切换驱动

把下面结构放在 `config.json` 中，替换示意地址、CA 和令牌。可选字段及默认值见[完整配置表](./config-json.md)。

```json
{
  "arena": {
    "type": "kubernetes",
    "publicHost": "challenge.example.org",
    "kubernetes": {
      "server": "https://k3s.example.org:6443",
      "ca": "请替换为集群 CA 的 PEM 证书正文",
      "token": "请替换为受限服务账号的令牌"
    }
  }
}
```

- 令牌由管理员签发并在过期前轮换。证书正文中的换行用 `\n` 表示。配置只读挂载到核心，不授予题目容器集群身份。
- 从 Docker 切换时，先停收申请并撤回队列，回收所有实例，确保旧环境没有未释放记录。保留同一数据库、KEK、赛事和题目版本。题目使用各节点能拉取的同一仓库 manifest 摘要，本机镜像 ID 不能直接迁到集群。
- 若已预填两组参数且入口主机名相同，只需切换 `arena.type`。若本机使用回环地址，还需调整 `arena.publicHost`。撤销 Docker 的组和 Socket 授权，执行 `docker compose up -d --force-recreate core`。确认容量刷新，再用 HTTP 与 TCP 各做一次试解和回收。驱动不会迁移运行中的进程。

### 自动容量

只有 `Ready=True`、允许调度且没有 `NoSchedule` 或 `NoExecute` 污点的节点参与汇总。核心读取 `status.allocatable`，按每台机器分别估算再求和。Docker 自动测算使用 `GET /info` 的 `MemTotal` 与 `NCPU`。

- 内存预留 25% 且至少 512 MiB，CPU 预留 20% 且至少 250m。一个等价槽位按 256 MiB 加 64 MiB 开销及 500m CPU 计算，取内存与 CPU 可容纳数量中的较小值。Kubernetes 还受可分配的 Pod 数量限制。
- 256 MiB 实例占 1 槽、320 MiB，512 MiB 实例占 2 槽、576 MiB。8 GiB、4 核的单机自动估算得到 6144 MiB 池和 6 槽。管理员可分别设置 Docker 槽位或内存上限。
- 所有协议共用一个端口池。一个双端口实例需要两个可用端口。预检没有合格节点时停止分配。测算不扣除其他业务的即时负载，正式赛前应在专用节点验证实际并发。

### 放行与回收

集群原生调度器决定 Pod 放置位置。每个实例使用独立 Pod，关闭服务账号令牌挂载，固定非 root 身份、只读根和资源限额。Calico 默认拒绝全部入站和出站，再仅对题目 Pod 允许 TCP 1 至 65535 入站。题目之间的通信由出站拒绝规则阻断。

核心确认 Pod 就绪后，按实例创建一个 NodePort Service，一次发布全部端口。选择器和 Pod UID 共同限定实例。暂停、禁赛、过期或释放时，核心删除 Service，回收时还要确认 Pod 和 Secret 消失。核心仍在运行时，续期超时会触发撤销重试。正常关闭核心时也会尝试撤销已管理的端口。网络规则传播和已有连接断开需要时间。核心或 API 失联时，已创建的 Service 不会自行过期，紧急停赛须从外层防火墙关闭题目端口池，再核对集群资源。

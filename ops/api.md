# API 与命令行

主站的接口前缀为 `/api/v1`。网页和 API 使用同一来源。先读取平台信息与当前会话，再按赛事、角色和操作范围调用接口。服务端会在每次请求时重新检查权限。

## 阅读 OpenAPI 3.1 契约

平台源码仓库中的 `docs/openapi.json` 是机器可读契约，`docs/api.html` 是可在本地打开的交互式索引，`docs/api.md` 解释业务流程。索引支持按方法、路径、权限和模块筛选，不会向服务发送请求。

| 位置 | 阅读重点 |
| --- | --- |
| `paths` | 方法、完整路径、参数、请求体和各状态码的响应格式 |
| `components.schemas` | 字段类型、枚举、必填项、引用关系及可空性 |
| `x-action`、`x-access`、`x-guards` | 操作名、授权范围与额外检查 |
| `x-view`、`x-private` | 响应视图及需要从日志中排除的敏感字段 |

本机演练可以先用[快速部署](../guide/quick-start.md)中的 HTTP 命令检查 `GET /api/v1/platform`。正式业务请求不可使用演示账号或关闭证书校验。

## 运行设置

平台管理员可以在[认证与策略](../config/config-json.md#runtime-settings)中操作以下接口。写入与试投、预检、导出都要求本人复核和 `If-Match` 平台版本。`412` 时重新读取设置再确认。

登录会话的 `smtpConfigured` 表示已配置外部 SMTP 账号，不保证投递成功。`PUT /platform/mail-settings` 始终用本人登录密码复核。其他操作（包括试投）在 `smtpConfigured=false` 时使用密码，配置账号后按 `policy` 执行。保存后重新读取 `GET /sessions/current`，切换本机邮箱和外部 SMTP 时须重新取得复核凭据。

| 资源 | 用途 |
| --- | --- |
| `GET / PUT /platform/mail-settings` | 读取或保存账号列表，只返回 `hasPassword` |
| `POST /platform/mail-settings/test` | 试投已保存或未保存的发信账号，返回投递阶段 |
| `GET / PUT /platform/storage-settings` | 维护可信附件主机 |
| `GET / PUT /platform/arena-settings` | 切换驱动，只返回 `hasToken` 和只读的 Docker 接口等非密文信息 |
| `POST /platform/arena-settings/check` | 只读预检，返回可用节点数、槽位、内存池和失败项 |
| `POST /platform/arena-settings/plan` | 导出不含凭据的 Kubernetes 隔离清单 |

## 人机验证与邮箱

`GET /platform` 的 `captcha` 对象说明当前方式、登录保护开关和公开参数。管理员通过 `GET /platform/captcha-policy` 查看策略及密钥保存状态，使用同一路径的 `PUT` 更新，须携带当前版本并完成本人复核。

- 内置验证先 `POST /identity/captcha`，再 `POST /identity/captcha/verify` 换取短期 `captchaToken`，两次请求和后续提交须使用相同的浏览器 Cookie。
- 第三方服务使用官方组件返回的凭据，直接作为 `captchaToken`。不要把服务端密钥发给浏览器。
- 启用时，申请邮箱验证码、激活链接和重置链接均须携带该字段，密码登录取决于 `protectLogin`。收到 `422 CAPTCHA` 时重新读取策略并验证，收到 `429` 时等候再试。详见[人机验证](../config/captcha.md)。

## 提交与回执

以下路径相对于 `/api/v1`，花括号表示需要替换的路径参数。

| 请求 | 用途 |
| --- | --- |
| `GET /contests` | 查看当前用户可见的比赛 |
| `GET /sessions/current` | 获取会话、权限和服务器时间 |
| `GET /contests/{contest}/workbench` | 读取赛程、参赛单位、设备状态和题目快照 |
| `POST /contests/{contest}/problems/{problem}/submissions` | 提交当前展示版本的答案 |
| `GET /contests/{contest}/receipts/{request}` | 通过本人原请求号查询是否已经受理 |
| `GET /contests/{contest}/events` | 订阅 SSE 事件提示，按授权重新获取业务快照 |

- 写入使用同源 `Origin`。有会话时同时发送 `X-CSRF-Token`。会话改变后重新读取。
- 每次写入使用独立 `Idempotency-Key`，长度为 12 至 128 个 ASCII 字母、数字、短横线或下划线。超时后先查询回执，同一业务重试沿用原号和原内容。
- 标记 `version` 的操作用 `If-Match` 携带当前对象的版本。标记 `step` 的操作需要与会话、路径、版本和内容绑定的 `X-Confirmation`。
- 正式序号 `sequence` 是十进制字符串，按大整数比较。`pending` 或 `held` 表示尚未完成判定。仅验证的请求不取新序号。
- SSE 的 `refresh` 提示重新获取快照，`revoked` 表示应清除旧授权状态。事件数量不能用来计算得分。

<a name="writeups"></a>

## 赛后题解与期限 {#writeups}

以下路径相对于 `/api/v1/contests/{contest}`。选手和审核人员的页面操作见[赛后题解](../guide/index.md#writeups)。

| 请求 | 用途 |
| --- | --- |
| `GET /writeup-policy` | 读取本场题解规则。省略 `durationSeconds` 表示不限时 |
| `PUT /writeup-policy` | 持有 `contest.configure` 的人员可在赛前、赛中、暂停期间和赛后修改。用 `GET /settings` 返回的赛事版本填写 `If-Match`，提交完整规则 |
| `GET /schedule` | 仅当 `state` 为 `ended` 且有 `endedAt` 时开放提交。以实际收卷时刻 `endedAt` 起算 |
| `GET /writeups` | 参赛者查看本单位各轮题解，审核人员查看已排除回避记录的队列。支持 `limit`（1 至 500）和 `offset` |
| `POST /files?purpose=writeup` | 用单个 `file` 表单项上传题解附件，取得文件编号 |
| `POST /writeups` | 提交 `text`、`file` 中的至少一项。首次自主提交省略 `previous`，修订时引用当前题解的编号与版本。保存返回的 `receipt` |
| `GET /writeups/{writeup}/versions` | 按提交版本倒序查阅回执。审核人员须通过 `POST /writeups/{writeup}/evidence` 调阅指定版本的原文和附件 |
| `POST /writeups/{writeup}/review` | 标记通过、退回补交或转调查。退回时填写新的 `deadline` |
| `POST /writeups/{writeup}/service` | 为有通知的题解登记送达证据或重发结果。自主提交且没有通知时无需登记 |

如需圈定核验名单，先通过 `GET /writeup-selection` 读取候选单位、榜单和政策版本，再依次调用 `POST /writeup-selection/preview` 和 `POST /writeup-selection` 预览并确认。可通过 `GET /writeup-selection/{selection}` 核对入选依据和期限。

**时限换算**　按整分钟设置，取值为 60 至 31536000 秒且为 60 的倍数。2 小时 30 分钟对应 `9000`，省略 `durationSeconds` 即清空时限。保存后立即生效。无题解记录时，具备有效资格的单位可在实际收卷后直接提交，限时赛事须早于 `endedAt` 加当前时长所得的截止时刻。

**已有题解**　按返回的 `deadline` 和 `canEdit` 判断能否提交，`deadline` 为 `null` 表示不限时。限时政策下，新入围单位从通知时刻获得完整时长，送达顺延与本场政策截止取较晚者，审核员指定的补交期限优先。清空时限后，所有未办结题解均不限时。核验名单中的 `deadline` 是当时的快照，`currentDeadline` 才是现行期限。

**团队修订**　`submittedBy` 记录首次提交账号。并发首交收到 `409` 或 `412` 时重新读取题解，避免覆盖队友的提交。其他成员（含队长）修改现有题解会收到 `403`。全队可查看历史版本和附件。

**附件校验**　仅支持 PDF（`.pdf`）、Word（`.doc`、`.docx`）、Markdown（`.md`、`.markdown`），单文件上限 50 MB。浏览器检查文件后缀，服务端同时核对后缀和文件头、文档目录结构或 UTF-8 文本特征。格式不符返回 `422`。上传文件后仍须提交题解。

## 核心命令

源码构建后从平台源码仓库根目录使用 `bin/core`。根目录核心镜像的入口为 `/core`。配置选择和数据库角色见[配置参考](../config/config-json.md)。

| 子命令 | 使用场景 |
| --- | --- |
| `version` | 查看当前核心程序信息 |
| `openapi`、`forms` | 向标准输出生成 API 契约或管理表单，不连接数据库 |
| `check-config` | 从标准输入解析完整 JSON 并检查所选驱动，需提供 `TIDE_ORIGIN` |
| `arena-plan` | 从标准输入读取无凭据的 `arena` 对象，输出 Kubernetes 资源声明 |
| `migrate` | 使用结构账号核对并执行数据库迁移 |
| `serve` | 启动可信核心。正式服务同一时间只能有一个写者 |
| `probe` | 根据监听端口检查本机 `/healthz`，成功退出码为 0 |
| `verify-files` | 核对数据库登记的材料与文件内容 |
| `bootstrap`、`recover` | 分别用于空库首次管理员初始化和受控的管理员恢复 |
| `demo`、`mailbox` | 在本机合成环境建立演示赛或读取模拟邮箱 |
| `rotate-contest-key`、`rotate-mail-key` | 使用受保护的操作文件维护赛事写入密钥或平台邮件密钥 |

`bootstrap`、`recover`、`mailbox` 和两条密钥维护命令需要额外传入一个受保护的操作文件路径。文件由执行用户持有，权限为 `0400`，只允许一个 JSON 对象。不要将口令、确认材料或邮件内容直接放到命令行。

## 核对生成结果

在平台源码仓库根目录执行。`cmp` 成功时不打印差异，命令不会覆盖已有契约。

```bash
go run ./cmd/core openapi | cmp - docs/openapi.json
go run ./cmd/core forms | cmp - web/src/forms.json
python3 -IB -Werror scripts/api_reference.py --check
```

接口发生变化时，同步核对操作清单、请求类型、前端表单和成功响应，确保文档与服务端的实际返回一致。

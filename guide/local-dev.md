# 本地开发与演练

开发库适合修改源码与调试 API。需要测试 HTTPS、附件分流或数据库恢复时，使用单独的受保护演练环境。

| 入口 | 访问地址 | 数据与运行方式 |
| --- | --- | --- |
| `scripts/local` | `http://127.0.0.1:24680` | Go 进程直接运行，Compose 提供 `tide_dev` 开发库 |
| `scripts/lab` | `https://127.0.0.1:24681` | 独立 HTTPS 演练栈，可在首次初始化时启用归档 |
| [根目录 Compose](./quick-start.md) | `http://127.0.0.1:8080` | 仅用编排文件启动，镜像提供默认配置，数据存入编排文件旁的 `./data/` |

三者各自管理数据和凭据。开发与演练只使用合成数据。

## 准备工具

使用 Linux amd64 或 arm64、Bash、GNU coreutils、`cmp`、OpenSSL、Docker Engine 和支持 `up --wait` 的 Compose v2。源码构建需要 Go 1.26.12 和 Node.js 24、npm。HTTPS 演练还需要 Python 3.9 及以上和支持 `req -addext` 的 OpenSSL。

以下命令需要平台源码访问权限，请从平台源码仓库根目录执行。首次构建需能够取得 `go.mod` 和 `web/package-lock.json` 指定的依赖。

```bash
scripts/build all
```

`scripts/build go` 单独生成 `bin/core` 和 `bin/backup`，并比对 OpenAPI 和表单。`scripts/build web` 单独完成前端依赖安装、测试与构建。

## 在本机启动

安装 Bubblewrap（`bwrap`）以便将 KEK 只读挂载给本地核心。`scripts/local up` 启动开发库、应用迁移并准备受限运行账号。开发库默认监听 `127.0.0.1:25433`。

```bash
scripts/local up
scripts/local run bin/core demo
scripts/local run bin/core serve
```

`demo` 仅在空库首次执行。打开 `http://127.0.0.1:24680`。另开终端，从同一目录运行 `scripts/local run bin/core probe`。退出码为 `0` 表示服务可用。

默认状态目录是 `$HOME/.local/state/tide-dev`，设置 `XDG_STATE_HOME` 后改为其下的 `tide-dev`。只在私有目录读取 `demo.json`。自定义 `TIDE_HOME` 时使用仓库外、当前用户所有、权限 `0700` 的绝对目录。需要调整端口时，在所有终端统一设置 `TIDE_PGPORT` 与 `TIDE_HTTP_PORT`。

按 `Ctrl+C` 停止核心，再执行 `scripts/local down`。数据卷会保留。下次只需启动数据库与核心。

## 隔离 HTTPS 演练

完成源码构建后，在独立的空演练环境按顺序执行。

```bash
scripts/lab db-plan
scripts/lab build
scripts/lab init-protected
scripts/lab up
scripts/lab demo
scripts/lab status
```

`init-protected` 和 `demo` 各执行一次。演练目录中的 `exercise/loopback.crt` 是回环证书，`exercise/demo.json` 保存合成账号。使用 `scripts/lab stop` 停止，使用 `scripts/lab up` 恢复。不要在已有普通演练卷上重复初始化归档。

要检查基础备份和 WAL 回放，请继续阅读[备份与恢复](../ops/backup-recovery.md)。

## 开发检查

```bash
scripts/check records
go vet ./...
go test ./...
(cd web && npm test && npm run check)
```

前端使用 React 19、TypeScript、Vite 和 Tailwind CSS v4。单元测试与类型检查依赖已安装的 `web/node_modules`，不需要浏览器。修改接口后还需核对[API 契约和表单](../ops/api.md)。

## 浏览器回归

使用独立的本地空库创建演示赛，保持上文的核心服务运行。测试会登录合成账号、接管答题设备并提交测试答案，只能使用可丢弃的演示环境。不要提供真实账号或将 `demo.json` 放入源码目录。

在另一终端从源码根目录执行以下命令。已有 Chromium 时，可将 `CYCTF_E2E_CHROMIUM` 设为其可执行文件的绝对路径，省略浏览器安装。

```bash
cd web
npx playwright install chromium
export CYCTF_E2E_DEMO="${TIDE_HOME:-${XDG_STATE_HOME:-$HOME/.local/state}/tide-dev}/demo.json"
export CYCTF_E2E_ORIGIN=http://127.0.0.1:24680
npm run test:e2e
```

通过 HTTPS 演练入口检查 Nginx 时，将 `CYCTF_E2E_ORIGIN` 设为 `https://127.0.0.1:24681`，同时将 `CYCTF_E2E_DEMO` 指向该演练环境的 `exercise/demo.json`。测试检查内容安全策略、外部请求、手机布局、键盘操作、断线与权限变化。测试结束后按对应环境的说明停止服务。

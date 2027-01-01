# 动态 Flag

出题时先选题目环境，再选判题规则。`environment` 决定是否启动实例，`flagSpec.mode` 决定答案如何生成。它们属于题目数据，不写入站点的 `config.json`。

## 用模板制作动态题

可从平台源码仓库根目录执行 `git submodule update --init -- templates`，或独立克隆[题目容器模板](https://github.com/XiaoYuYC/cyctf-challenge-templates)到 `templates/` 目录。每个目录都有独立的 Dockerfile、Compose 和入口脚本。除了六个基础服务示例，还有三道带网页和服务端判题的互动题。

| 题目容器 | 玩法 | 本地预览命令 |
| --- | --- | --- |
| [星图校准](https://github.com/XiaoYuYC/cyctf-challenge-templates/tree/main/flag-leet) | 按字母大小写读取八组信号 | `./templates/flag-leet/preview.sh` |
| [潮汐航线](https://github.com/XiaoYuYC/cyctf-challenge-templates/tree/main/flag-wordlist) | 按坐标依次收集五个港名 | `./templates/flag-wordlist/preview.sh` |
| [信标调度](https://github.com/XiaoYuYC/cyctf-challenge-templates/tree/main/flag-starlark) | 根据拍号选择通道并拼接读数 | `./templates/flag-starlark/preview.sh` |

预览需要支持 Linux 容器的 Docker Engine 或 Docker Desktop、Compose v2、Python 3 和 POSIX Shell。打开脚本显示的 `http://127.0.0.1:<端口>/`，解题正确后可以看到合成 Flag。使用远程 Docker 时，需将该端口转发到本机。按回车或 Ctrl+C 退出并清理。

题目 Compose 仅用于本地调试，正式赛由平台按后台配置调度镜像并强制执行隔离。交付前请运行 `./templates/.github/scripts/verify.sh` 完成全部模板的沙盒自检。

1. 在私有出题环境中替换示例谜面、解题逻辑或基础服务的摘要应答。实例启动时只接收平台注入的 `CYCTF_FLAG`，入口将它写入权限为 `0400` 的 `/tmp/cyctf-flag`，清除变量后启动服务。容器只核对谜题解答，选手仍需将拿到的 Flag 提交至平台计分。
2. 按[镜像与端口要求](../config/arena.md)准备好审核过的镜像。在后台选择「题库入库」或「本场临时题」，填写题名、题面和分类，选择动态环境，在 `image` 填写完整镜像地址，如 `registry.example.org/ctf/web:v1`。选择协议，按容器实际监听情况设置 1 至 8 个不同的目标端口（1 至 65535）、内存和 Flag 规范。
3. 题库题目需创建场次副本，再配置本场计分规则。先预演 Flag 规则，再用实际镜像试解、判题和回收。题目资料由后台保存，无需从容器读取题目配置。

## 选择模式

`environment` 为 `dynamic` 时可使用下列五种模式。省略规范时采用 `hmac`、`uuid` 格式和区分大小写的比较。无环境题与静态环境题使用静态判题材料，不生成动态归属记录。

| 模式 | 适用场景 | 出题接口中的字段与约束 |
| --- | --- | --- |
| `static` | 所有参赛单位使用同一个固定答案 | 提供 `staticFlag`，必须符合平台格式。不要把它放入题面、镜像或日志 |
| `hmac` | 按参赛单位与启动版本分配答案 | 使用 HMAC-SHA256。`format` 可为 `uuid` 或 `hex`。后者的 `tokenLength` 默认 32，允许 16 至 64 之间的偶数 |
| `leet` | 改变英文字母大小写，保留拼写和分隔符 | `basePhrase` 至少含 16 个 ASCII 字母，必须启用 `caseSensitive`。[短语示例](https://github.com/XiaoYuYC/cyctf-challenge-templates/blob/main/docs/leet.md) |
| `wordlist` | 由多个词槽组成可读答案 | `template` 引用 `wordlists` 中的词槽。每个词槽至少两项，组合数至少 65,536。[模板与完整词表](https://github.com/XiaoYuYC/cyctf-challenge-templates/blob/main/docs/wordlist.md) |
| `starlark` | 需要自定义、可重复的生成规则 | `script` 定义 `gen_flag(ctx)`，返回符合格式的完整字符串。[脚本示例](https://github.com/XiaoYuYC/cyctf-challenge-templates/blob/main/docs/starlark.md) |

每题只接受一个答案，`maxFlags` 固定为 `1`。平台固定外层标识，内部长度为 1 至 100 个允许的可打印 ASCII 字符。词表项不得为空、含空格或花括号。关闭大小写敏感时，忽略大小写后相同的词也算重复。

## 预演一次规则

在后台点击「Flag 预演」，按上表的示例填写输入。词表模式先填「词表模板」，再点击「同步模板槽位」逐项粘贴候选词。Starlark 需手动点击「实时预演」。样本数选 3 时，第 1、2 行可对比不同单位，第 1、3 行可对比同一单位的不同启动版本。确认格式校验全部通过后，在动态题的「Flag 规范」中填写同样的规则。

具备题目编辑权限的工作人员可以调用 `POST /api/v1/contests/{contest}/flag-preview`。以下请求体只选择生成方式，不包含答案、脚本或密钥。

```json
{
  "flagSpec": {
    "mode": "hmac",
    "format": "hex",
    "tokenLength": 32,
    "caseSensitive": true,
    "maxFlags": 1
  },
  "judging": "exact",
  "sampleCount": 3
}
```

`sampleCount` 可选 1 至 5，默认为 3。动态预演使用合成的参赛单位和启动版本，不写入正式提交、不占用正式序号。固定答案模式不返回派生样本。检查返回的格式、长度与版本变化，避免保存或公开预演结果。

## 派发与判题

1. 出题端与预演端共用规范校验。脚本、词表、短语和固定答案按敏感材料处理，对外只显示允许公开的规则信息。
2. 核心按赛事、题目、规则版本、参赛单位、启动版本和密钥版本确定派发上下文。团队赛以团队为单位，不能把队员当成不同参赛单位。
3. 发生重置或换版时，按实际生效的题目与启动版本核对派发和判题。不要仅凭容器名称推断答案是否变化。
4. 查重与归属异常用于提示人工复核，不能仅凭一条线索自动认定违规。处置前核对原回执与版本记录。

## Starlark 的边界

脚本最大 16 KiB，执行上限为 100000 步，单次运行预算 50 毫秒。引擎会使用 100 个合成样本预检查，并核对启动版本变化。`ctx` 是冻结的只读上下文，不能依赖网络、文件系统或外部服务。

预演通过只说明规则满足输入和执行约束。正式开放前，还要在[独立靶机](../config/arena.md)上完成实际题目的试解、重置、回收与换版检查。

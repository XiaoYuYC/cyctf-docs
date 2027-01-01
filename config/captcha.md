# 人机验证

用平台管理员账号打开 **办赛后台 → 认证与策略 → 人机验证配置**，点击「设置人机验证」。配置保存在 PostgreSQL，完成本人复核后立即生效。无需改动 `config.json`、重启容器或重新加载 Nginx。

## 选择验证方式

| 方式 | 使用体验 | 需要准备 |
| --- | --- | --- |
| 关闭（`none`，默认） | 沿用原有邮件和登录流程 | 无。IP 限流与邮箱冷却仍生效 |
| 拼图滑块（`slider`） | 按住滑块，把拼图移到缺口后松开。鼠标和触屏均可操作 | 无。图片和验证均在站内完成 |
| 工作量证明（`pow`） | 点击「开始本地计算」，网页在后台计算并显示尝试次数 | 难度 14 至 24 位，默认 18 位。每增加一位，平均工作量翻倍 |
| Cloudflare Turnstile（`turnstile`） | 在站内显示 Cloudflare 验证组件 | 站点公钥和服务端密钥，浏览器和核心均需访问外网 |
| Google reCAPTCHA（`recaptcha`） | v2 使用勾选框，v3 提交时自动评分 | 相应版本的公钥和密钥，浏览器和核心均需访问外网 |

网络隔离的站点可选择拼图或工作量证明。拼图检查位置、耗时和拖动轨迹。计算验证在 HTTPS 和 localhost 上使用 Web Crypto，普通 HTTP 下使用本地 TypeScript 实现。难度过高会增加等待时间和移动设备耗电，建议先用默认值在参赛设备上试用。工作量证明增加批量请求的成本，无法单独证明操作者是真人。

## 设置保护范围

1. 选择验证方式，先保留「同时保护密码登录」为关闭。保存时核对配置并完成本人复核。
2. 在另一个浏览器打开站点，用测试邮箱申请验证码、重发激活邮件或重置邮件。验证失败不会发送邮件，也不会消耗目标邮箱的额度。邮箱收件还需单独配置 [SMTP](./secrets-and-tls.md)。
3. 需要保护密码登录时再勾选对应选项（`protectLogin`）。**管理员也受此限制**。保留原管理员会话，在另一浏览器确认能够登录后再退出。已登录用户给本人邮箱发送复核验证码时免做人机验证。

设置变更后，旧的站内挑战和一次性凭据失效。验证通过后的站内凭据绑定当前浏览器，有效期 120 秒，只能使用一次。密码输入错误、邮件处于冷却期或提交失败后，请重新验证。第三方凭据由对应服务核验。

## 使用外部服务

在服务商控制台登记站点实际使用的域名，并与 `TIDE_ORIGIN` 的主机名保持一致。后台的「站点公钥」可发给浏览器，「服务端密钥」只用于核心请求官方核验接口。服务端密钥加密保存，之后界面只显示是否已保存。同一服务留空沿用原密钥，更换服务商必须重新填写。切换站点公钥或 reCAPTCHA 版本时，请一并填写配套密钥。关闭或改用内置验证会清除当前服务端密钥。

| 服务 | 浏览器访问 | 核心服务访问 |
| --- | --- | --- |
| [Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) | `challenges.cloudflare.com` | `https://challenges.cloudflare.com/turnstile/v0/siteverify` |
| [reCAPTCHA](https://developers.google.com/recaptcha/docs/verify) | `www.google.com` 和 `www.gstatic.com` | `https://www.google.com/recaptcha/api/siteverify` |
| 勾选「使用 www.recaptcha.net」 | `www.recaptcha.net` 和 `www.gstatic.com` | `https://www.recaptcha.net/recaptcha/api/siteverify` |

- [reCAPTCHA v3](https://developers.google.com/recaptcha/docs/v3) 使用 `cyctf` 操作名。最低分范围为 0 至 1，默认 0.5。分数不足、缺少评分或操作名不符均拒绝。v2 不使用评分阈值。
- 在无法稳定访问 Google 主域名的网络中，可选 `www.recaptcha.net`。切换后仍需确认静态资源与核验接口均可访问。核心直接通过 HTTPS 连接表中地址，超时 5 秒，拒绝重定向和自定义地址。网络故障不会自动降级为关闭验证。
- 新打开的页面会使用当前服务所需的内容安全策略（CSP）。如果切换服务前已打开页面，请刷新页面。外层代理若额外设置了 CSP，须检查两层限制是否冲突。
- 如多人经同一反向代理访问，请确认入口限流看到的来源地址。核验失败时检查站点域名、密钥版本、外网连通性和浏览器 CSP 提示。不要在日志、工单或截图中附带密钥、验证凭据或邮件验证码。

// 无需安装站点依赖即可核对配置示例与字段表。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

const site = fileURLToPath(new URL('../', import.meta.url))
const read = file => readFileSync(resolve(site, file), 'utf8')
const reference = read('config/config-json.md')
const snippets = [...reference.matchAll(/^## (精简版|完整版) config\.json\n(?:(?!^## )[\s\S])*?^```json\n([\s\S]*?)\n```$/gm)]
assert.deepEqual(snippets.map(m => m[1]), ['精简版', '完整版'], '请保留两套独立、可复制的 JSON 示例')
const [simple, example] = snippets.map(m => JSON.parse(m[2]))
assert.deepEqual(simple, {}, '镜像默认配置应为空对象')
const tlsPage = read('config/secrets-and-tls.md')
for (const term of ['465', '587', 'implicit', 'starttls', 'AUTH LOGIN', 'AUTH PLAIN', 'TLS 1.2', '证书']) {
  assert.ok(tlsPage.includes(term), `缺少 SMTP 配置说明 ${term}`)
}
const captchaPage = read('config/captcha.md')
for (const term of ['认证与策略', 'PostgreSQL', 'none', 'slider', 'pow', 'turnstile', 'recaptcha',
  '14 至 24', '120 秒', 'www.recaptcha.net', 'www.gstatic.com', 'v2', 'v3', '0.5', 'protectLogin']) {
  assert.ok(captchaPage.includes(term),
    `缺少人机验证说明 ${term}`)
}
assert.ok(!('captcha' in example) && !('captcha' in simple), '人机验证只在管理后台设置')
assert.ok(read('.vitepress/config.mts').includes("link: '/config/captcha'"), '人机验证缺少导航入口')
const nonEmpty = '可选（有默认值，不可设空）'
const requirements = {
  'server.addr': [nonEmpty, 'TIDE_ADDR'],
  'server.accel': ['可选', 'TIDE_ACCEL'],
  'server.web': ['可选', 'TIDE_WEB'],
  'storage.home': [nonEmpty, 'TIDE_HOME'],
  'storage.files': [nonEmpty, 'TIDE_FILES'],
  'database.host': [nonEmpty, 'PGHOST'],
  'database.port': [nonEmpty, 'PGPORT'],
  'database.sslMode': [nonEmpty, 'PGSSLMODE'],
  'database.runtimeUser': [nonEmpty, 'PGUSER'],
  'database.runtimePassword': ['可选', '—'],
  'database.schemaUser': [nonEmpty, 'PGUSER'],
  'database.schemaPassword': ['可选', '—'],
  'security.kek': ['可选', '—'],
  dockerSocket: [nonEmpty, 'TIDE_DOCKER_SOCKET']
}
const names = Object.keys(requirements).sort()
assert.equal(names.length, 14)
function exampleFields(config, source) {
  const fields = Object.entries(config).flatMap(([section, values]) => {
    if (section === 'dockerSocket') return [[section, values]]
    assert.ok(values && typeof values === 'object' && !Array.isArray(values) && Object.keys(values).length,
      `${source} 配置分组无效 ${section}`)
    return Object.entries(values).map(([name, value]) => [`${section}.${name}`, value])
  })
  assert.deepEqual(fields.map(([name]) => name).sort(), names, `${source} 必须且仅列出 14 个基础设施字段`)
  assert.ok(config.dockerSocket === '/var/run/docker.sock', '示例仅使用默认本机套接字')
  for (const [name, value] of fields) {
    if (name.endsWith('Password') || name === 'security.kek') {
      assert.ok(value === '', `${source} 的 ${name} 必须留空`)
    }
  }
  return fields
}
const fields = exampleFields(example, 'JSON 示例')

function tableRows(header, count) {
  const tables = reference.split(/\n{2,}/).filter(block => block.startsWith(header + '\n'))
  assert.equal(tables.length, count, `表头或表格数量不符 ${header}`)
  const width = header.split('|').length - 2
  return tables.flatMap(block => {
    const [, separator, ...rows] = block.trimEnd().split('\n')
    assert.equal(separator, '| --- '.repeat(width) + '|', `表格分隔行不符 ${header}`)
    assert.ok(rows.length, `字段表为空 ${header}`)
    return rows
  })
}

const table = new Map()
for (const line of tableRows('| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |', 5)) {
  const row = line.match(/^\| `([a-z][\w.]*)` \| (字符串数组|对象数组|对象|字符串|布尔值|整数) \| ([^|]+) \| `([^`]+)` \| `([A-Z0-9_]+|—)` \| [^|]+ \|$/)
  assert.ok(row, '配置字段行格式不符')
  const [, name, type, requirement, defaultValue, env] = row
  assert.ok(!table.has(name), `配置字段重复 ${name}`)
  assert.deepEqual([requirement, env], requirements[name], `必填规则或环境变量不符 ${name}`)
  table.set(name, { type, defaultValue })
}
assert.deepEqual([...table.keys()].sort(), names, '配置字段缺失或多余')
for (const [name, value] of fields) {
  const type = Number.isInteger(value) ? '整数' : { string: '字符串', boolean: '布尔值' }[typeof value]
  const defaultValue = typeof value === 'string' && value ? value : JSON.stringify(value)
  assert.ok(isDeepStrictEqual(table.get(name), { type, defaultValue }), `配置类型或默认值不符 ${name}`)
}

// Keep runtime operations independent of infrastructure, even in standalone builds.
const groups = {
  'mail.accounts[]': {
    host: ['字符串'], port: ['整数'], from: ['字符串'], login: ['字符串'],
    senderName: ['字符串', '""'], tls: ['字符串', '"auto"'], bypassCertVerify: ['布尔值', 'false'],
    password: ['字符串', null], provider: ['字符串', ''],
    accountPerMinute: ['正整数', '10'], providerPerMinute: ['正整数', '30'], domainPerMinute: ['正整数', '20']
  },
  'arena.docker': {
    firstPort: ['整数', '24000'], lastPort: ['整数', '24999'], slots: ['整数', '0'], poolMiB: ['整数', '0'],
    network: ['字符串', 'cyctf-challenges'], runtime: ['字符串', '""']
  },
  'arena.kubernetes': {
    server: ['字符串'], ca: ['字符串'], token: ['字符串', null], namespace: ['字符串', 'tide-arena'],
    firstPort: ['整数', '30000'], lastPort: ['整数', '32767'], runtimeClass: ['字符串', 'tide-runsc']
  }
}
const header = '| 嵌套字段 | 类型 | 是否必填 | 默认值与约束 |'
const nested = tableRows(header, Object.keys(groups).length)
const common = tableRows('| 后台字段 | 类型 | 是否必填 | 默认值与约束 |', 2)
assert.deepEqual(common.map(row => row.split('|').slice(1,4).map(s => s.trim())), [
  ['`trustedFiles`', '字符串数组', '保存时必填'],
  ['`type`', '字符串', '保存时必填'],
  ['`publicHost`', '字符串', '启用时必填']
])
for (const [group, fields] of Object.entries(groups)) {
  const sections = reference.split(/^###? /m).filter(section => section.startsWith(group + ' · '))
  assert.equal(sections.length, 1, `缺少或重复配置分组 ${group}`)
  const rows = sections[0].split(/\n{2,}/).find(block => block.startsWith(header + '\n'))
  assert.ok(rows, `缺少嵌套字段表 ${group}`)
  const expected = new Map(Object.entries(fields))
  for (const line of rows.trimEnd().split('\n').slice(2)) {
    const row = line.match(/^\| `(\w+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/)
    assert.ok(row, `嵌套字段行格式不符 ${group}`)
    const [, key, type, required, detail] = row
    assert.ok(expected.has(key), `字段重复或未知 ${group}.${key}`)
    const [kind, value] = expected.get(key)
    assert.equal(type, kind, `类型不符 ${group}.${key}`)
    const status = value === null ? '首次或更换目标时必填' : value === undefined ? '必填' : '可选'
    assert.equal(required, status, `必填规则不符 ${group}.${key}`)
    if (value) assert.ok(detail.startsWith('默认 `' + value + '`'), `默认值不符 ${group}.${key}`)
    expected.delete(key)
  }
  assert.equal(expected.size, 0, `嵌套字段缺失 ${group}`)
}
const runtimeCount = common.length + nested.length
assert.equal(runtimeCount, 28, '后台设置字段数不符')
const arena = read('config/arena.md')
for (const text of ['`image`', '`ports`', '1 至 65535', '非特权端口绑定', 'IfNotPresent', 'NodePort', 'tide-runsc', '自动容量', 'dockerSocket', '预检', '隔离清单']) {
  assert.ok(arena.includes(text), `靶机页缺少 ${text} 的说明`)
}
for (const doc of [reference, arena, tlsPage, read('guide/quick-start.md'), read('ops/production.md')]) {
  assert.ok(doc.includes('认证与策略'), '缺少后台设置入口')
}

const defaults = { PGDATABASE: 'tide_exercise', TIDE_ORIGIN: 'http://127.0.0.1:8080', TIDE_PORT: '8080' }
const hostVariables = tableRows('| 变量 | 是否必填 | 默认值 | 作用 |', 1).map(line => {
  const row = line.match(/^\| `([A-Z0-9_]+)` \| 可选 \| ([^|]+) \| [^|]+ \|$/)
  assert.ok(row, `Compose 宿主机参数应标为可选 ${line}`)
  if (Object.hasOwn(defaults, row[1])) {
    assert.equal(row[2], '`' + defaults[row[1]] + '`', `Compose 默认值不符 ${row[1]}`)
  }
  return row[1]
})
const siteVariables = Object.keys(defaults).sort()
assert.deepEqual(hostVariables.sort(), ['COMPOSE_PROJECT_NAME', ...siteVariables],
  'Compose 宿主机参数缺失、重复或多余')
const quickStart = read('guide/quick-start.md')
const envBlock = quickStart.match(/^```dotenv\n([\s\S]*?)\n```$/m)
assert.ok(envBlock, '快速部署页缺少 .env 示例')
const envNames = [...envBlock[1].matchAll(/^([A-Z0-9_]+)=/gm)].map(match => match[1])
assert.deepEqual(envNames.sort(), siteVariables, '快速部署页的 .env 示例与配置表不一致')
assert.ok(quickStart.includes(defaults.TIDE_ORIGIN + '/api/v1/platform'), '快速部署页缺少默认 HTTP 健康检查')
const proxy = tlsPage.match(/^```nginx\n([\s\S]*?)\n```$/m)
assert.ok(proxy, '缺少宿主机 Nginx 配置示例')
for (const directive of ['listen 443 ssl;', 'ssl_certificate ', 'ssl_certificate_key ',
  'add_header Strict-Transport-Security ', 'client_max_body_size 101m;',
  `proxy_pass ${defaults.TIDE_ORIGIN};`, 'proxy_set_header Host $http_host;', 'proxy_buffering off;']) {
  assert.ok(proxy[1].includes(directive), `反向代理示例缺少 ${directive}`)
}

// 独立构建只需要文档源码。在主仓中额外检查配置样例和服务镜像。
const hasExample = existsSync(resolve(site, '../config.example.json'))
if (hasExample) {
  const rootExample = JSON.parse(read('../config.example.json'))
  exampleFields(rootExample, '主仓 config.example.json')
  assert.ok(isDeepStrictEqual(example, rootExample), '完整版和主仓示例不一致')
  if (existsSync(resolve(site, '../docs/openapi.json'))) {
    const api = JSON.parse(read('../docs/openapi.json'))
    const props = name => api.components.schemas[name].properties
    for (const [name, group] of [['MailAccountInput','mail.accounts[]'], ['ArenaDocker','arena.docker'],
      ['ArenaKubernetesInput','arena.kubernetes']]) {
      assert.deepEqual(Object.keys(props(name)).sort(), Object.keys(groups[group]).sort(), `${name} 后台字段与 API 不符`)
    }
    assert.deepEqual(Object.keys(props('StorageSettingsInput')), ['trustedFiles'])
    assert.deepEqual(Object.keys(props('ArenaSettingsInput')).sort(), ['docker','kubernetes','publicHost','type'])
    assert.equal(props('MailAccountInput').password.writeOnly, true)
    assert.equal(props('ArenaKubernetesInput').token.writeOnly, true)
  }
}
// 公开仓独立构建只做结构检查。挂在主仓时直接运行当前源码的严格解码器，
// 也可通过 CYCTF_CORE 指定可信核心二进制。传原始文本以捕获重复键。
const parent = resolve(site, '..')
const withSource = hasExample && existsSync(resolve(parent, 'cmd/core/main.go'))
const binary = process.env.CYCTF_CORE
if (binary || withSource) {
  const env = { TIDE_ORIGIN: 'http://127.0.0.1:8080' }
  for (const key of ['PATH', 'HOME', 'TMPDIR', 'GOROOT', 'GOPATH', 'GOCACHE', 'GOMODCACHE',
    'GOPROXY', 'GOTOOLCHAIN', 'GOWORK', 'GOTELEMETRY', 'GOFLAGS', 'CGO_ENABLED']) {
    if (process.env[key] !== undefined) env[key] = process.env[key]
  }
  const command = binary ? resolve(binary) : 'go'
  const args = binary ? ['check-config'] : ['run', '-buildvcs=false', './cmd/core', 'check-config']
  for (const [, label, input] of snippets) {
    const result = spawnSync(command, args, { cwd: parent, env, input, timeout: 180000 })
    assert.equal(result.status, 0, `${label}未通过 core check-config，请核对配置或 Go 工具链`)
  }
  const invalid = [{mail:{}}, {storage:{trustedFiles:[]}}, {arena:{}}]
  for (const input of invalid) {
    const result = spawnSync(command, args, {cwd:parent, env, input:JSON.stringify(input), timeout:180000})
    assert.ok(result.status > 0 && result.stderr.toString().includes('管理后台'), '核心须拒绝旧字段并提示迁移')
  }
  console.log('精简版与完整版均通过 core check-config，旧配置已被拒绝')
}
if (hasExample && existsSync(resolve(site, '../docker-compose.yml'))) {
  const source = read('../docker-compose.yml')
  const compose = source.replace(/^\s*#.*$/gm, '')
  assert.ok(!/docker\.sock|group_add|DOCKER_GID/.test(compose), '默认编排不得启用 Docker Socket')
  assert.ok(source.includes('# group_add: ["${DOCKER_GID}"]') &&
    source.includes('# - /var/run/docker.sock:/var/run/docker.sock'), '单机直连须显式授权')
  const inputs = new Set([...compose.matchAll(/\$\{([A-Z0-9_]+):-/g)].map(match => match[1]))
  assert.deepEqual([...inputs].sort(), siteVariables, '主仓 Compose 变量与配置表不一致')
  assert.ok(compose.includes('"${TIDE_PORT:-8080}:8080"'), '主仓 HTTP 映射与文档不一致')
  assert.ok(compose.includes('TIDE_ORIGIN: ${TIDE_ORIGIN:-http://127.0.0.1:${TIDE_PORT:-8080}}'),
    '主仓来源默认值与文档不一致')
  assert.deepEqual([...new Set([...compose.matchAll(/- \.\/data\/(\w+):/g)].map(match => match[1]))].sort(),
    ['db', 'files', 'keys', 'state'], '主仓的持久化目录与文档不一致')
  const services = [...compose.matchAll(/^  ([\w-]+):\s*\n    image:\s*["']?([^\s"'#]+)["']?/gm)]
  assert.equal(services.length, 3, '请核对主仓 Compose 服务与镜像声明')
  for (const [, service, image] of services) {
    assert.ok(quickStart.includes(`| \`${service}\` | \`${image}\` |`), `快速部署页与主仓 ${service} 镜像不一致`)
  }
  console.log(`已核对主仓 config.example.json 和 docker-compose.yml 中的 ${services.length} 个镜像`)
}

const pages = ['index.md', ...globSync('{guide,config,ops}/**/*.md', { cwd: site })]
const paths = new Set(pages.map(file => resolve(site, file)))
for (const [, target] of read('index.md').matchAll(/^\s+link: \/(.*)$/gm)) {
  const page = target.endsWith('/') ? target + 'index.md' : target + '.md'
  assert.ok(paths.has(resolve(site, page)), `首页指向未知页面 ${page}`)
}
for (const file of pages) {
  const source = read(file).replace(/^```[^\n]*\n[\s\S]*?^```$/gm, '')
  assert.ok(!source.includes('{{'), `${file} 含 Vue 插值，命令模板请使用独立代码块`)
  for (const [, target, fragment] of source.matchAll(/\]\(([^)#\s]+)(?:#([^)]+))?\)/g)) {
    if (target.startsWith('https://')) continue
    const dest = resolve(site, dirname(file), target)
    assert.ok(paths.has(dest), `${file} 指向未知页面 ${target}`)
    if (fragment) {
      const page = read(dest)
      assert.ok(page.includes(`{#${fragment}}`), `${file} 指向未知 VitePress 锚点 ${fragment}`)
      assert.ok(page.includes(`<a name="${fragment}"></a>`), `${file} 缺少对应的 GitHub 锚点 ${fragment}`)
    }
  }
}
console.log(`已核对 ${pages.length} 个页面、${table.size} 个配置字段和 ${runtimeCount} 个后台字段的类型与必填规则、${hostVariables.length} 个 Compose 宿主机参数`)

// 发布前确认部署路径下的静态页面和本地资源都能直接访问。
if (process.argv.includes('--built')) {
  const dist = resolve(site, '.vitepress/dist')
  const prefix = (process.env.DOCS_BASE || '/').trim().replace(/^\/+|\/+$/g, '')
  const base = prefix ? `/${prefix}/` : '/'
  const origin = 'https://docs.example.invalid'
  for (const file of pages) {
    const page = file.replace(/\.md$/, '.html')
    const html = readFileSync(resolve(dist, page), 'utf8')
    if (file !== 'index.md') {
      const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
      assert.ok(main && /<h1\b/.test(main) && /<p\b/.test(main), `${page} 未渲染正文`)
    }
    const url = new URL(base + page, origin)
    for (const [, value] of html.matchAll(/<(?:a|img|link|script)\b[^>]*?\s(?:href|src)="([^"]+)"/g)) {
      const target = new URL(value, url)
      if (target.origin !== origin) continue
      assert.ok(target.pathname.startsWith(base), `${page} 中的路径超出站点根目录 ${value}`)
      const relative = decodeURIComponent(target.pathname.slice(base.length))
      const path = relative.endsWith('/') || !relative ? relative + 'index.html' : relative
      assert.ok(statSync(resolve(dist, path)).isFile(), `${page} 中的资源不存在 ${value}`)
    }
  }
  console.log(`已核对 ${base} 下的静态页面和本地资源`)
}

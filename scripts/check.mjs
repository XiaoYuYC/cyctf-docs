// 无需安装站点依赖即可核对配置示例与字段表。
import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

const site = fileURLToPath(new URL('../', import.meta.url))
const read = file => readFileSync(resolve(site, file), 'utf8')
const reference = read('config/config-json.md')
const snippet = reference.match(/^```json\n([\s\S]*?)\n```$/m)
assert.ok(snippet, '配置页缺少完整的 JSON 代码块')
const example = JSON.parse(snippet[1])
// 16 个 JSON 字段均可省略。能否显式清空由字段本身的校验规则决定。
const nonEmpty = '可选（有默认值，不可设空）'
const requirements = {
  'server.addr': nonEmpty,
  'server.accel': '可选',
  'server.web': '可选',
  'storage.home': nonEmpty,
  'storage.files': nonEmpty,
  'storage.trustedFiles': '可选',
  'database.host': nonEmpty,
  'database.port': nonEmpty,
  'database.sslMode': '可选', // 用 disable 关闭，空字符串无效。
  'database.runtimeUser': nonEmpty,
  'database.runtimePasswordFile': nonEmpty,
  'database.schemaUser': nonEmpty,
  'database.schemaPasswordFile': nonEmpty,
  'security.kekFile': nonEmpty,
  'mail.smtpFile': '可选',
  'arena.configFile': '可选'
}
const names = Object.keys(requirements).sort()
assert.equal(names.length, 16, 'JSON 配置应包含 16 个可选字段')

function exampleFields(config, source) {
  assert.ok(!Object.hasOwn(config.server ?? {}, 'origin') && !Object.hasOwn(config.database ?? {}, 'name'),
    `${source} 不得包含站点来源或库名，请使用 TIDE_ORIGIN 和 PGDATABASE`)
  const fields = Object.entries(config).flatMap(([section, values]) => {
    assert.ok(values && typeof values === 'object' && !Array.isArray(values) && Object.keys(values).length,
      `${source} 配置分组无效 ${section}`)
    return Object.entries(values).map(([name, value]) => [`${section}.${name}`, value])
  })
  assert.deepEqual(fields.map(([name]) => name).sort(), names, `${source} 与必填规则的字段不一致`)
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
for (const line of tableRows('| 字段 | 类型 | 是否必填 | JSON 默认值 | 环境变量 | 用途与约束 |', 6)) {
  const row = line.match(/^\| `([a-z][\w.]*)` \| (字符串数组|字符串|布尔值|整数) \| ([^|]+) \| `[^`]+` \| `([A-Z0-9_]+)` \| [^|]+ \|$/)
  assert.ok(row, `配置字段行格式不符 ${line}`)
  const [, name, type, requirement, env] = row
  assert.ok(!table.has(name), `配置字段重复 ${name}`)
  assert.equal(requirement, requirements[name], `是否必填标注不符 ${name}`)
  assert.ok(env !== 'TIDE_ORIGIN' && env !== 'PGDATABASE', `环境变量 ${env} 不对应 JSON 字段`)
  table.set(name, type)
}
assert.deepEqual([...table.keys()].sort(), names, '配置字段缺失或多余')
for (const [name, value] of fields) {
  const type = Array.isArray(value) && value.every(item => typeof item === 'string') ? '字符串数组'
    : Number.isInteger(value) ? '整数' : { string: '字符串', boolean: '布尔值' }[typeof value]
  assert.equal(table.get(name), type, `配置类型不符 ${name}`)
}

const hostVariables = tableRows('| 变量 | 是否必填 | 默认值 | 作用 |', 1).map(line => {
  const row = line.match(/^\| `([A-Z0-9_]+)` \| 可选 \| [^|]+ \| [^|]+ \|$/)
  assert.ok(row, `Compose 宿主机参数应标为可选 ${line}`)
  return row[1]
})
const siteVariables = ['PGDATABASE', 'TIDE_HTTPS_PORT', 'TIDE_ORIGIN']
assert.deepEqual(hostVariables.sort(), ['COMPOSE_PROJECT_NAME', ...siteVariables],
  'Compose 宿主机参数缺失、重复或多余')
const quickStart = read('guide/quick-start.md')
const envBlock = quickStart.match(/^```dotenv\n([\s\S]*?)\n```$/m)
assert.ok(envBlock, '快速部署页缺少 .env 示例')
const envNames = [...envBlock[1].matchAll(/^([A-Z0-9_]+)=/gm)].map(match => match[1])
assert.deepEqual(envNames.sort(), siteVariables, '快速部署页的 .env 示例与配置表不一致')

// 独立构建只需要文档源码。在主仓中额外检查配置样例和服务镜像。
const hasExample = existsSync(resolve(site, '../config.example.json'))
if (hasExample) {
  const rootExample = JSON.parse(read('../config.example.json'))
  exampleFields(rootExample, '主仓 config.example.json')
  assert.ok(isDeepStrictEqual(example, rootExample), '配置示例与主仓不一致')
}
if (hasExample && existsSync(resolve(site, '../docker-compose.yml'))) {
  const compose = read('../docker-compose.yml')
  const inputs = new Set([...compose.matchAll(/\$\{([A-Z0-9_]+):-/g)].map(match => match[1]))
  assert.deepEqual([...inputs].sort(), siteVariables, '主仓 Compose 变量与配置表不一致')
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
console.log(`已核对 ${pages.length} 个页面、${table.size} 个配置字段的类型与必填规则、${hostVariables.length} 个 Compose 宿主机参数`)

// 发布前确认部署路径下的静态页面和本地资源都能直接访问。
if (process.argv.includes('--built')) {
  const dist = resolve(site, '.vitepress/dist')
  const prefix = (process.env.DOCS_BASE || '/').trim().replace(/^\/+|\/+$/g, '')
  const base = prefix ? `/${prefix}/` : '/'
  const origin = 'https://docs.example.invalid'
  for (const file of pages) {
    const page = file.replace(/\.md$/, '.html')
    const html = readFileSync(resolve(dist, page), 'utf8')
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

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
const fields = Object.entries(example).flatMap(([section, values]) => {
  assert.ok(values && typeof values === 'object' && !Array.isArray(values), `配置分组无效 ${section}`)
  return Object.entries(values).map(([name, value]) => [`${section}.${name}`, value])
})
assert.ok(fields.length, '配置示例不能为空')
const table = new Map()
for (const line of reference.split('\n')) {
  const row = line.match(/^\| `([a-z][\w.]*)` \| (字符串数组|字符串|布尔值|整数) \| `([^`]+)` \| `([A-Z0-9_]+)` \| .+ \|$/)
  if (!row) continue
  const [, name, type] = row
  assert.ok(!table.has(name), `配置字段重复 ${name}`)
  table.set(name, type)
}
assert.deepEqual([...table.keys()].sort(), fields.map(([name]) => name).sort(), '配置字段缺失或多余')
for (const [name, value] of fields) {
  const type = Array.isArray(value) && value.every(item => typeof item === 'string') ? '字符串数组'
    : Number.isInteger(value) ? '整数' : { string: '字符串', boolean: '布尔值' }[typeof value]
  assert.equal(table.get(name), type, `配置类型不符 ${name}`)
}

// 独立构建只需要文档源码。主仓的两个输入就绪时，额外校验配置和每个服务的镜像。
if (['../config.example.json', '../docker-compose.yml'].every(file => existsSync(resolve(site, file)))) {
  assert.ok(isDeepStrictEqual(example, JSON.parse(read('../config.example.json'))), '配置示例与主仓不一致')
  const compose = read('../docker-compose.yml')
  const quickStart = read('guide/quick-start.md')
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
console.log(`已核对 ${pages.length} 个页面和 ${table.size} 个配置字段`)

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

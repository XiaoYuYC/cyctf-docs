import { defineConfig } from 'vitepress'

const prefix = (process.env.DOCS_BASE || '/').trim().replace(/^\/+|\/+$/g, '')
const base = prefix ? `/${prefix}/` : '/'

const sections = [
  {
    text: '使用指南',
    items: [
      { text: '概述与架构', link: '/guide/' },
      { text: '快速部署', link: '/guide/quick-start' },
      { text: '本地开发与演练', link: '/guide/local-dev' }
    ]
  },
  {
    text: '配置参考',
    items: [
      { text: 'config.json', link: '/config/config-json' },
      { text: '密钥、邮件与 TLS', link: '/config/secrets-and-tls' },
      { text: '人机验证', link: '/config/captcha' },
      { text: '靶机驱动与直连端口', link: '/config/arena' }
    ]
  },
  {
    text: '部署与运维',
    items: [
      { text: '生产部署与回滚', link: '/ops/production' },
      { text: '备份与恢复', link: '/ops/backup-recovery' },
      { text: '动态 Flag', link: '/ops/dynamic-flags' },
      { text: 'API 与命令行', link: '/ops/api' }
    ]
  }
]

export default defineConfig({
  lang: 'zh-CN',
  title: '创宇 CTF',
  description: '自托管在线解题赛平台的部署指南、配置参考与运维手册',
  base,
  cleanUrls: false,
  srcExclude: ['README.md'],
  appearance: true,
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: base + 'mark.svg' }]],
  themeConfig: {
    logo: '/mark.svg',
    socialLinks: [{ icon: 'github', link: 'https://github.com/XiaoYuYC/cyctf-docs', ariaLabel: '文档源码' }],
    nav: [
      { text: '首页', link: '/' },
      { text: '使用指南', link: '/guide/', activeMatch: '^/guide/' },
      { text: '配置参考', link: '/config/config-json', activeMatch: '^/config/' },
      { text: '部署与运维', link: '/ops/production', activeMatch: '^/ops/' }
    ],
    sidebar: sections,
    outline: { level: [2, 3], label: '本页目录' },
    sidebarMenuLabel: '文档目录',
    returnToTopLabel: '返回顶部',
    skipToContentLabel: '跳到正文',
    darkModeSwitchLabel: '外观',
    lightModeSwitchTitle: '切换至浅色模式',
    darkModeSwitchTitle: '切换至深色模式',
    docFooter: { prev: '上一页', next: '下一页' },
    footer: {
      message: '文档与站点源码采用 <a href="https://github.com/XiaoYuYC/cyctf-docs/blob/main/LICENSE">MIT 许可</a> · 平台软件另行授权',
      copyright: '版权所有 © 2026 hujiayucc'
    },
    notFound: {
      title: '找不到页面',
      quote: '请检查网址，或通过搜索查找所需的文档。',
      linkLabel: '返回首页',
      linkText: '返回首页'
    },
    search: {
      provider: 'local',
      options: {
        miniSearch: {
          options: {
            // 索引和浏览器共用分词方式，同时允许按完整配置名检索。
            tokenize: (text: string) => {
              const words = text.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9_]+(?:\.[a-z0-9_]+)*/gu) ?? []
              return words.flatMap(word => {
                if (/^[a-z0-9_]/.test(word)) return word.includes('.') ? [word, ...word.split('.')] : [word]
                return word.length < 2 ? [word] : Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2))
              })
            }
          }
        },
        translations: {
          button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
          modal: {
            displayDetails: '显示详细内容',
            resetButtonTitle: '清空搜索',
            backButtonTitle: '返回',
            noResultsText: '没有找到相关内容',
            footer: {
              selectText: '选择', selectKeyAriaLabel: '回车键',
              navigateText: '切换', navigateUpKeyAriaLabel: '上方向键',
              navigateDownKeyAriaLabel: '下方向键', closeText: '关闭', closeKeyAriaLabel: '退出键'
            }
          }
        }
      }
    }
  },
  markdown: {
    config(md) {
      const fence = md.renderer.rules.fence!
      md.renderer.rules.fence = (tokens, idx, options, env, renderer) => {
        const block = tokens[idx]
        if (block.info.trim() !== 'mermaid') return fence(tokens, idx, options, env, renderer)
        return `<MermaidDiagram source="${encodeURIComponent(block.content)}" />\n`
      }
    }
  }
})

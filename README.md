# 创宇 CTF 文档

[在线文档](https://xiaoyuyc.github.io/cyctf-docs/) · [快速部署](guide/quick-start.md) · [配置参考](config/config-json.md) · [部署与运维](ops/production.md)

本仓库使用 VitePress 维护创宇 CTF 的简体中文文档。站点可以独立构建，无需平台源码、镜像或部署凭据。

## 本地预览

使用 Node.js 24 和 npm，在仓库根目录运行以下命令，打开终端显示的本地地址。

```bash
npm ci && npm run docs:dev
```

## 校验与构建

```bash
npm run docs:check
npm run docs:build
npm run docs:preview
```

`docs:check` 使用 Node.js 内置模块核对 14 个基础设施字段、28 个后台设置字段、文档链接和锚点。文档作为平台的 `website/` 子模块时，还会核对上级目录中的 `config.example.json` 、`docker-compose.yml` 和可用的 OpenAPI 契约，并通过主仓 Go 源码执行 `core check-config`，逐份验证精简版和完整版。独立仓库如有可信的本地核心程序，可设置 `CYCTF_CORE` 为其绝对路径执行相同检查。`docs:build` 生成 `.vitepress/dist/` 并检查页面和静态资源。

要在本机预览 GitHub Pages 的子路径，可在同一终端运行以下命令。

```bash
export DOCS_BASE=/cyctf-docs/
npm run docs:build
npm run docs:preview
```

## 发布与许可

向 `main` 推送后，[GitHub Actions](https://github.com/XiaoYuYC/cyctf-docs/actions/workflows/pages.yml) 会自动构建并部署到 <https://xiaoyuyc.github.io/cyctf-docs/>。也可在该工作流中选择 **Run workflow** 重新发布。

本仓库的文档与站点源码采用 [MIT 许可](LICENSE)，版权归 hujiayucc 所有。平台软件与镜像另行授权。提交示例时请使用保留域名和合成数据，勿包含私有源码、凭据或真实部署信息。

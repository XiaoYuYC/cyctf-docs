---
layout: home
title: 首页
titleTemplate: 创宇 CTF 文档
hero:
  name: 创宇 CTF
  text: 自托管在线解题赛平台
  tagline: 用一套服务管理报名、出题、判分、封榜和赛后题解审核。先在本机完成一场演练，再为自己的比赛配置站点与独立靶机。
  image:
    src: /platform.svg
    alt: 主站与两个隔离的题目节点
  actions:
    - theme: brand
      text: 快速上手
      link: /guide/quick-start
    - theme: alt
      text: 配置参考
      link: /config/config-json
features:
  - title: 个人与团队赛事
    details: 按参赛单位管理报名、成绩和环境配额。实际收卷后可直接提交题解，团队共交一份，仅原提交账号可修改。
    link: /guide/
    linkText: 了解赛制与架构
  - title: 提交与计分
    details: 单写者为正式提交编号，数据库保存回执。断线后可按原请求号查询，榜单遵循封榜范围。
    link: /ops/api
    linkText: 查看接口约定
  - title: 本机演练
    details: 用合成赛事体验选手与主办方视角，或在独立的 HTTPS 环境里验证附件和归档。
    link: /guide/local-dev
    linkText: 启动开发环境
  - title: 五种 Flag 规则
    details: 从固定答案到按参赛单位派发的动态答案，出题、试解与判题共用同一套规则。
    link: /ops/dynamic-flags
    linkText: 选择出题方式
  - title: 独立题目沙盒
    details: 可在单机 Docker 上试解，再用同一题库切到独立 k3s 集群。NodePort 直连题目，容量随可调度节点自动更新。
    link: /config/arena
    linkText: 规划靶机容量
  - title: 备份与恢复
    details: 配合加密物理全备、连续 WAL 和附件快照，在独立数据库中核对提交、成绩和材料。
    link: /ops/backup-recovery
    linkText: 了解恢复流程
---

[文档与站点源码](https://github.com/XiaoYuYC/cyctf-docs)按 [MIT 许可](https://github.com/XiaoYuYC/cyctf-docs/blob/main/LICENSE)公开。部署平台需要另行取得软件和镜像的使用权限。

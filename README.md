# 精准资助服务系统

基于 `Next.js + Prisma + Better Auth + Vercel AI SDK` 的校园资助识别与管理系统，覆盖任务执行、名单管理、AI 分析、审计追溯与对外只读 API。

---

## 1. 核心能力

- 统计任务与执行批次管理（创建、执行、结果回溯）
- 候选名单查询与导出（CSV）
- 学生级与批次级 AI 分析（DOCX 报告）
- 主数据管理（学生 / 辅导员带班 / 一卡通消费）
- 对外只读 Open API（PAT 鉴权）
- 安全审计与角色权限控制

---

## 2. 技术栈

- `Next.js 16`（App Router）
- `React 19`
- `TypeScript`
- `Prisma 7` + `PostgreSQL`
- `Better Auth`
- `Vercel AI SDK`
- `shadcn/ui` + `Tailwind CSS`

---

## 3. 本地快速开始

### 3.1 环境要求

- `Node.js`: `^20.19.0 || ^22.12.0 || >=24.0.0`
- `npm`: `>=10.5.0`

```bash
nvm use
node -v && npm -v
```

### 3.2 环境变量

复制并按实际填写：

```bash
cp .env.example .env
```

至少需要：

- `DATABASE_URL`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `BETTER_AUTH_TRUSTED_ORIGINS`
- `INITIAL_ADMIN_NAME`
- `INITIAL_ADMIN_EMAIL`
- `INITIAL_ADMIN_PASSWORD`

### 3.3 安装与初始化

```bash
npm install
npm run prisma:migrate
npm run prisma:generate
npm run db:seed:admin
npm run db:seed:rule
```

### 3.4 启动

```bash
npm run dev
```

默认地址：`http://localhost:3000`

---

## 4. 开发与验收命令

```bash
# 开发
npm run dev
npm run lint
npm run build

# Prisma
npm run prisma:generate
npm run prisma:migrate
npm run prisma:studio

# Chat 与接口回归
npm run chat:smoke
npm run api:role-matrix

# 同步外部三表到本地
npm run db:sync:core

# 生产相关初始化脚本
npm run db:init:prod
npm run db:setup:sync-user

# 本地脱敏 demo 库
npm run db:anonymize:demo
```

---

## 5. 内网生产发布（本地构建 + SCP）

> 仅保留内网发布流程，云端发布文档已下线。

### 5.1 本地打包

```bash
# 首次发布建议带 postgres 包
APP_VERSION=$(date +%Y%m%d%H%M%S) npm run deploy:pack -- --with-postgres

# 日常发布（仅 app）
APP_VERSION=$(date +%Y%m%d%H%M%S) npm run deploy:pack
```

产物路径：`dist/releases/<APP_VERSION>/`

### 5.2 上传

```bash
npm run deploy:scp -- <APP_VERSION> <user@host> /opt/poverty
```

### 5.3 远端执行

```bash
# 首次发布
ssh <user@host> "bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> first"

# 日常发布
ssh <user@host> "bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> update"

# 回滚
ssh <user@host> "bash /opt/poverty/releases/<OLD_VERSION>/remote-release.sh <OLD_VERSION> update --skip-load"
```

---

## 6. 项目目录（精简后）

- `app/`：页面与 API 路由
- `components/`：前端组件
- `lib/`：业务逻辑、权限、助手工具
- `prisma/`：数据模型与迁移
- `scripts/`：运维、测试、数据脚本
- `deploy/`：部署脚本
- `DOC/`：保留的核心文档
- `dist/releases/`：发布包（建议仅保留最近一个版本）

---

## 7. 文档清单（保留）

- [数据库结构说明](DOC/database-schema.md)
- [外部三表同步操作手册](DOC/external-sync-runbook.md)
- [生产部署与本地脱敏操作手册](DOC/deploy-and-demo-runbook.md)
- [列表页 UI 规范](DOC/list-page-ui-standard.md)
- [表单与 Select 规范](DOC/form-ui-standard.md)
- [中文排版规范](DOC/ui-typography-cn.md)

---

## 8. 维护约定

- `dist/releases` 只保留最近可回滚版本，避免仓库膨胀。
- 对外接口只保留只读能力（查询/下载），不开放任务写操作。
- 涉及新增助手能力时，同步更新 `lib/assistant-skills-registry.ts`。

# 生产部署与本地脱敏操作手册

最后更新：2026-03-26

---

## 1. 目标

本手册覆盖两条独立链路：

1. 内网生产发布（本地构建镜像 + SCP + 远端 Docker Compose）
2. 本地脱敏生成独立 demo 库（不覆盖原始本地库）

---

## 2. 内网生产发布（Linux 目标机）

### 2.1 目录约定

生产机目录使用：

1. `/opt/poverty/releases/<APP_VERSION>`：每次发布包
2. `/opt/poverty/shared`：长期文件（`.env.prod`）
3. `/opt/poverty/current`：当前版本软链（由发布脚本维护）

### 2.2 本地打包（macOS arm64 构建 linux/amd64）

```bash
# 首次发布（含 postgres:16 镜像包）
APP_VERSION=$(date +%Y%m%d%H%M%S) \
  npm run deploy:pack -- --with-postgres

# 日常发布（仅 app）
APP_VERSION=$(date +%Y%m%d%H%M%S) \
  npm run deploy:pack

# Docker Hub 不可达时，指定内网 Node 基础镜像
APP_VERSION=$(date +%Y%m%d%H%M%S) \
  NODE_IMAGE=<your-registry>/node:22-bookworm-slim \
  npm run deploy:pack -- --with-postgres

# 可选：显式指定 Postgres 镜像打包平台
# POSTGRES_PLATFORM=linux/amd64
```

生成目录：`dist/releases/<APP_VERSION>/`，包含：

1. `poverty-app_<APP_VERSION>_linux_amd64.tar.gz`
2. `postgres_16.tar.gz`（仅 `--with-postgres`）
3. `docker-compose.prod.yml`
4. `release.env`
5. `remote-release.sh`
6. `.env.prod.example`

### 2.3 上传到生产机

```bash
npm run deploy:scp -- <APP_VERSION> <user@host> /opt/poverty
```

首次上传后，先在生产机准备：

```bash
cp /opt/poverty/releases/<APP_VERSION>/.env.prod.example /opt/poverty/shared/.env.prod
vim /opt/poverty/shared/.env.prod
```

### 2.4 远端执行发布

```bash
# 首次发布（会执行 app-init）
ssh <user@host> \
  "bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> first"

# 首次发布重试（目标机仍无存量数据时）
ssh <user@host> \
  "bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> first --fresh-db"

# 日常发布（不执行 app-init）
ssh <user@host> \
  "bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> update"
```

远端脚本默认动作：

1. `docker load` app 镜像
2. `up -d db`
3. `run --rm app-migrate`
4. `first` 模式下执行 `run --rm app-init`
5. `up -d app`

说明：

1. 生产编排使用 `pull_policy: never`，离线环境不会自动拉 Docker Hub；需先完成 `docker load`。
2. 若首次发布失败（如 `P3009/P3018`）且机器仍无存量数据，可用 `first --fresh-db` 自动清卷重跑。

```bash
bash /opt/poverty/releases/<APP_VERSION>/remote-release.sh <APP_VERSION> first --fresh-db
```

### 2.5 回滚

```bash
ssh <user@host> \
  "bash /opt/poverty/releases/<OLD_VERSION>/remote-release.sh <OLD_VERSION> update --skip-load"
```

如果旧镜像未在本机缓存，去掉 `--skip-load`。

### 2.6 必备环境变量（`/opt/poverty/shared/.env.prod`）

1. `POSTGRES_DB`
2. `POSTGRES_USER`
3. `POSTGRES_PASSWORD`
4. `DB_PUBLIC_PORT`
5. `BETTER_AUTH_SECRET`
6. `BETTER_AUTH_URL`
7. `INITIAL_ADMIN_EMAIL`
8. `INITIAL_ADMIN_PASSWORD`
9. `SYNC_DB_USER`
10. `SYNC_DB_PASSWORD`

## 3. 同步账号权限验收

使用同步账号连生产库，验证：

```sql
-- 应成功
SELECT COUNT(*) FROM public.students;

-- 应失败（无结构权限）
ALTER TABLE public.students ADD COLUMN should_fail int;

-- 应失败（无 TRUNCATE）
TRUNCATE TABLE public.students;
```

目标权限：仅三表 `SELECT/INSERT/UPDATE/DELETE`，禁止 `CREATE/ALTER/DROP/TRUNCATE`。

---

## 4. 本地脱敏生成 demo 库

### 4.1 执行命令

```bash
npm run db:anonymize:demo
```

### 4.2 脱敏策略

1. 源库：`DATABASE_URL`
2. 目标库：`DEMO_DATABASE_URL`（独立库）
3. 标识字段全量替换（不可逆且可重复，基于 `ANONYMIZE_SALT`）
4. 金额与时间保真
5. demo 库只保留首管理员并补默认规则

### 4.3 保护机制

1. 若源库与 demo 库相同，脚本会拒绝执行
2. 脚本不会写入源库

---

## 5. 建议验收清单

1. `docker compose ps` 中 `db/app` 状态正常
2. 首次发布后可使用首管理员登录
3. 同步账号 DML 正常、DDL 被拒绝
4. 新版本可启动，旧版本可回滚
5. `db:anonymize:demo` 后三表计数与源库一致

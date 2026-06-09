# 外部三表同步操作手册（本地开发库）

最后更新：2026-03-25  
适用范围：仅同步以下外部主数据到本地

1. `students`
2. `counselor_classes`
3. `card_transactions`

说明：本系统中，以上三表依赖外部同步；其余表为系统自身业务表（任务、批次、审计、AI 等）。

---

## 1. 同步目标

本手册用于“一键把远程库三表同步到本地”，并同时清理本地测试业务数据，保留系统配置能力。

保留（不会被清空）示例：

1. 模型配置：`llm_model_configs`
2. 对外密钥：`api_access_tokens`
3. 用户与角色：`user`、`roles`、`user_roles`
4. 其他系统配置表

清空（用于清掉本地测试痕迹）：

1. `stat_tasks`
2. `stat_task_runs`
3. `stat_task_results`
4. `stat_task_summaries`
5. `stat_run_student_summaries`
6. `stat_run_ai_reports`
7. `export_jobs`
8. `audit_logs`
9. `llm_usage_logs`

---

## 2. 前置条件

1. 本地 `.env` 中已配置：
   - `DATABASE_URL`（本地库）
   - `REMOTE_DATABASE_URL`（远程库）
2. 本地可访问远程 PostgreSQL 网络。
3. 已安装依赖：`npm install`

---

## 3. 一键执行命令

```bash
npm run db:sync:core
```

对应脚本：

- [`scripts/db/sync-remote-core-tables.mjs`](/Users/travins/dev/campus/poverty/scripts/db/sync-remote-core-tables.mjs)

脚本会自动执行：

1. 对齐本地三表必要字段结构
   - `students` 自动补 `mz/jg`
   - `card_transactions.source_txn_id` 扩为 `varchar(200)`
2. 清空本地测试业务表（见上文清单）
3. 从远程全量导入三表
4. 输出本地/远程行数对比与未匹配学生交易数

---

## 4. 执行后验收

脚本输出应包含：

1. 三表行数一致：
   - `students: remote=... local=...`
   - `counselor_classes: remote=... local=...`
   - `card_transactions: remote=... local=...`
2. 未匹配学生交易统计：
   - `card_transactions unmatched students: ...`

如需手动复查，可运行：

```bash
node -e 'require("dotenv").config(); const { Client } = require("pg"); (async()=>{ const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect(); for (const t of ["students","counselor_classes","card_transactions"]) { const r = await c.query("SELECT COUNT(*)::bigint AS count FROM public." + t); console.log(t + ":" + r.rows[0].count); } await c.end(); })().catch(e=>{console.error(e);process.exit(1);});'
```

---

## 5. 同步策略约定（重要）

1. 外部同步只负责三表，系统业务表不参与外部回灌。
2. `card_transactions.student_no` 作为业务关联键使用，数据库层不再依赖 `students` 外键约束。
3. `card_transactions` 中允许保留“找不到 students 的历史交易”，系统统计会按业务口径过滤。
4. 本地开发阶段可反复执行本脚本，作为“远程数据镜像刷新”机制。

---

## 6. 常见问题

### Q1：同步后任务/审计不见了？

正常现象。本脚本会清空测试业务表，避免历史测试数据干扰联调。

### Q2：系统配置会丢吗？

不会。模型配置、密钥管理、用户角色等配置表默认保留。

### Q3：后续字段变化怎么办？

优先更新：

1. `prisma/schema.prisma`
2. `scripts/db/sync-remote-core-tables.mjs`
3. 本文档与 `DOC/database-schema.md` 中的对应表结构说明

确保“结构、脚本、文档”三者口径一致。

### Q4：Kettle `Merge Rows` 报字段类型不一致（Date vs Timestamp）？

这是两路输入字段布局不一致导致的。处理建议：

1. 在进入 `Merge Rows` 前，用 `Select Values` 统一字段顺序与类型。
2. 对时间字段（如 `updated_at`）两路都统一转成 `Timestamp`。
3. 两路输入按同一业务主键排序后再合并。

### Q5：不传 `updated_at` 会报 `NOT NULL` 怎么办？

系统已为以下表增加数据库默认值 `CURRENT_TIMESTAMP`：

1. `students.updated_at`
2. `counselor_classes.updated_at`

对应迁移：

- [`prisma/migrations/20260325154500_add_default_updated_at_for_sync_tables/migration.sql`](/Users/travins/dev/campus/poverty/prisma/migrations/20260325154500_add_default_updated_at_for_sync_tables/migration.sql)

### Q6：历史同步链路报 `fk_card_txn_student` 外键错误怎么办？

当前基线已移除该外键约束，允许“交易先到、学生后到”的同步场景。

对应迁移：

- [`prisma/migrations/20260326103000_drop_card_txn_student_fk/migration.sql`](/Users/travins/dev/campus/poverty/prisma/migrations/20260326103000_drop_card_txn_student_fk/migration.sql)

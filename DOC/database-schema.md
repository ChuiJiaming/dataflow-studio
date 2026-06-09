# 精准资助服务系统数据库结构说明

最后更新：2026-03-18  
对应文件：`prisma/schema.prisma`  
数据库：PostgreSQL（`public` schema）

---

## 1. 文档范围

本文档覆盖当前系统已落地的 Prisma 数据模型，重点包含：

- 认证与权限（Better Auth + 角色）
- 主数据与交易数据
- 统计任务与执行批次
- AI 配置/缓存/批次报告/Token 用量
- 对外接口 PAT 与审计日志

如需逐字段精确类型，请以 `prisma/schema.prisma` 为准。

---

## 2. 枚举定义

### 2.1 业务枚举

- `TxnStatus`: `SUCCESS | FAILED | REVERSED | CANCELED`
- `RuleStatus`: `ACTIVE | INACTIVE`
- `TaskRunMode`: `MANUAL | SCHEDULED`
- `StudentScopeType`: `ALL | GRADE`
- `TaskStatus`: `ENABLED | DISABLED`
- `TaskRunStatus`: `PENDING | RUNNING | SUCCESS | FAILED`
- `SummaryDimensionType`: `COLLEGE | MAJOR | GRADE`
- `ExportType`: `CANDIDATE_LIST | SUMMARY`
- `ExportStatus`: `PENDING | PROCESSING | SUCCESS | FAILED`

### 2.2 安全与权限枚举

- `AuditAction`: `LOGIN | QUERY | CREATE | UPDATE | DELETE | EXPORT | TASK_RUN`
- `RoleCode`: `ADMIN | FUNDING_STAFF | COUNSELOR | AUDITOR`

### 2.3 AI 枚举

- `RunAiReportStatus`: `QUEUED | PROCESSING | SUCCESS | PARTIAL | FAILED | SKIPPED`
- `LlmUsageCallType`: `STUDENT_SUMMARY | RUN_REPORT`
- `LlmUsageTriggerSource`: `AUTO_BATCH | MANUAL`

---

## 3. 模型分组

## 3.1 认证与权限域

### 3.1.1 `user`（Better Auth 用户表）

关键字段：

- `id`（PK）
- `name`
- `email`（唯一）
- `emailVerified`
- `image`
- `createdAt` / `updatedAt`

关系：

- `user -> session`（1:N）
- `user -> account`（1:N）
- `user -> user_roles`（1:N）
- `user -> api_access_tokens`（1:N）

### 3.1.2 `session` / `account` / `verification`

由 Better Auth 使用：

- `session.token` 唯一
- `session.userId`、`account.userId` 均外键到 `user.id`

### 3.1.3 `roles` / `user_roles`

- `roles.code` 唯一（`RoleCode`）
- `user_roles` 唯一键：`(user_id, role_id)`

---

## 3.2 主数据与交易域

### 3.2.1 `students`

主键：`student_no`（`varchar(32)`）  
关键字段：`name`、`college_code`、`college_name`、`major_name`、`grade`、`class_name`、`status`、`mz`、`jg`

说明：

- `status` 当前为字符串字段（`varchar(10)`），由上游同步口径决定。
- 索引：`idx_students_college_grade(college_code, grade)`

### 3.2.2 `counselor_classes`

主键：`id`（字符串）  
关键字段：`counselor_no`、`counselor_name`、`grade`、`class_name`、`is_active`

说明：

- `is_active` 当前为字符串字段（常见值：`1/0` 或 `true/false`）。

### 3.2.3 `card_transactions`

主键：`id`（字符串）  
关键字段：`source_txn_id(varchar(200))`、`student_no`、`txn_time`、`amount`、`terminal_name`、`txn_type`、`txn_status`

关系与索引：

- 外键：`student_no -> students.student_no`
- 索引：`idx_card_txn_student_time(student_no, txn_time)`
- 索引：`idx_card_txn_time(txn_time)`

---

## 3.3 统计任务域

### 3.3.1 `stat_rules`

规则主表，关键字段：

- `id`（PK）
- `name`（唯一）
- `status`（`RuleStatus`）
- `is_default`（默认规则标记）
- `created_by`

### 3.3.2 `stat_rule_conditions`

规则条件表，关键字段：

- `rule_id`
- `metric_key`
- `operator`
- `threshold_value`
- `logic_group`

约束：

- 唯一键：`uk_rule_metric(rule_id, metric_key)`

### 3.3.3 `stat_tasks`

统计任务表，关键字段：

- `task_name`
- `rule_id`
- `start_date` / `end_date`
- `student_scope_type` / `student_scope_grade`
- `run_mode` / `schedule_cron`
- `status`
- `created_by`

### 3.3.4 `stat_task_runs`

批次表，关键字段：

- `task_id`
- `run_no`（同任务内唯一）
- `data_watermark`
- `started_at` / `finished_at`
- `status`（`TaskRunStatus`）
- `error_message`
- `triggered_by`

约束：

- 唯一键：`uk_task_run_no(task_id, run_no)`

### 3.3.5 `stat_task_results`

批次学生结果快照，关键字段：

- `run_id` + `student_no`（唯一）
- `total_txn_count`
- `total_amount`
- `consume_days`
- `avg_monthly_txn_count`
- `avg_daily_amount`
- `is_candidate`
- `condition_checks`（JSON）
- `selection_reason`（JSON）
- `analysis_signals`（JSON）

索引：

- `idx_results_run_candidate(run_id, is_candidate)`

### 3.3.6 `stat_task_summaries`

批次汇总维度表，关键字段：

- `run_id`
- `dimension_type`
- `dimension_value`
- `candidate_count`
- `student_count`

约束：

- 唯一键：`uk_summary_dimension(run_id, dimension_type, dimension_value)`

---

## 3.4 导出与审计域

### 3.4.1 `export_jobs`

历史导出任务表（兼容保留）：

- `run_id`
- `export_type`
- `status`
- `file_path`
- `requested_by`

### 3.4.2 `audit_logs`

审计日志表：

- `user_id`
- `action`（`AuditAction`）
- `resource_type`
- `resource_id`
- `request_payload`（JSON）
- `ip`
- `user_agent`
- `created_at`

索引：

- `idx_audit_user_time(user_id, created_at)`
- `idx_audit_action_time(action, created_at)`

---

## 3.5 对外 API Token（PAT）域

### 3.5.1 `api_access_tokens`

管理员代管的对外调用 Token：

- `user_id`：Token 归属用户
- `created_by`：创建该 Token 的管理员
- `label`
- `token_prefix`
- `token_hash`（校验用）
- `token_value`（当前实现保留明文，便于随时复制）
- `scopes`（JSON）
- `last_used_at` / `last_used_ip` / `last_used_user_agent`
- `revoked_at`

约束与索引：

- 唯一键：`uk_api_access_tokens_hash(token_hash)`
- 索引：`idx_api_access_tokens_user_time(user_id, created_at)`
- 索引：`idx_api_access_tokens_revoked_at(revoked_at)`

---

## 3.6 AI 域

### 3.6.1 `llm_model_configs`

模型配置单例表（`singleton_key = default`）：

- `api_base_url`
- `api_key_encrypted`
- `selected_model_id`（单人总结模型）
- `student_summary_prompt`
- `report_model_id`（批次总结模型）
- `run_report_prompt`

### 3.6.2 `stat_run_student_summaries`

单人总结缓存：

- 唯一键：`(run_id, student_no)`
- `model_id`
- `prompt_hash`
- `context_hash`
- `summary_text`
- `context_payload`（JSON）
- `generated_at`

### 3.6.3 `stat_run_ai_reports`

批次 AI 处理状态与报告：

- 唯一键：`run_id`
- `status`（`RunAiReportStatus`）
- 进度：`total_candidates`、`processed_count`、`success_count`、`failure_count`
- 失败明细：`failed_student_nos`（JSON）
- 报告字段：`report_model_id`、`report_prompt_hash`、`report_context_hash`、`report_text`
- Token 字段：
  - `student_input_tokens` / `student_output_tokens`
  - `report_input_tokens` / `report_output_tokens`
  - `total_tokens`
- 时间字段：
  - `started_at` / `finished_at`
  - `student_phase_started_at` / `student_phase_finished_at`
  - `report_phase_started_at` / `report_phase_finished_at`
- `requested_by`
- `error_message`

### 3.6.4 `llm_usage_logs`

模型调用用量日志：

- `run_id`（可空）
- `student_no`（可空）
- `call_type`（`STUDENT_SUMMARY | RUN_REPORT`）
- `trigger_source`（`AUTO_BATCH | MANUAL`）
- `model_id`
- `input_tokens` / `output_tokens` / `total_tokens`
- `usage_available`
- `created_at`

索引：

- `idx_llm_usage_run_time(run_id, created_at)`
- `idx_llm_usage_model_time(model_id, created_at)`
- `idx_llm_usage_type_time(call_type, created_at)`

---

## 4. 核心关系图（文字版）

1. `stat_rules -> stat_rule_conditions`（1:N）  
2. `stat_rules -> stat_tasks`（1:N）  
3. `stat_tasks -> stat_task_runs`（1:N）  
4. `stat_task_runs -> stat_task_results / stat_task_summaries`（1:N）  
5. `stat_task_runs -> stat_run_ai_reports`（1:1）  
6. `stat_task_runs -> stat_run_student_summaries`（1:N）  
7. `stat_task_runs -> llm_usage_logs`（1:N）  
8. `students -> card_transactions / stat_task_results / stat_run_student_summaries / llm_usage_logs`（1:N）  
9. `user -> user_roles -> roles`（权限）  
10. `user -> api_access_tokens`（对外接口身份归属）

---

## 5. 迁移与同步建议

1. 每次更新 schema 后执行：

```bash
npm run prisma:migrate
npm run prisma:generate
```

2. 开发环境若出现 Prisma 字段不识别（例如新增 phase 字段）：

- 先确认迁移已执行
- 再执行 `prisma generate`
- 最后重启 dev server

3. 外部三表同步操作说明见：[DOC/external-sync-runbook.md](external-sync-runbook.md)

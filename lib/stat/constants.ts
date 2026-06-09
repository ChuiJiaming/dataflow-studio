export const APP_TIMEZONE = "Asia/Shanghai";

export const VALID_TXN_TYPES = [
  "在线刷卡消费",
  "支付码消费",
  "收款码消费",
  "离线刷卡消费",
] as const;

export const METRIC_KEYS = [
  "total_txn_count",
  "total_amount",
  "consume_days",
  "avg_monthly_txn_count",
  "avg_daily_amount",
] as const;

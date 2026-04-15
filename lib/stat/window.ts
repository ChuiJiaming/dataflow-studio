const DAYS_PER_MONTH_BASE = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MONTHLY_TXN_COUNT_METRIC_KEY = "avg_monthly_txn_count";

function toDateOnlyString(value: Date | string) {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

function toUtcMidnight(value: Date | string) {
  return new Date(`${toDateOnlyString(value)}T00:00:00.000Z`);
}

export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function windowDaysInclusive(start: Date | string, end: Date | string) {
  const startDate = toUtcMidnight(start);
  const endDate = toUtcMidnight(end);
  const days = Math.floor((endDate.getTime() - startDate.getTime()) / MS_PER_DAY) + 1;

  return Math.max(0, days);
}

export function isWindowLongerThan30Days(start: Date | string, end: Date | string) {
  return windowDaysInclusive(start, end) > 30;
}

export function assertWindowLongerThan30Days(start: Date | string, end: Date | string) {
  if (!isWindowLongerThan30Days(start, end)) {
    throw new Error("统计区间必须大于30天。");
  }
}

export function shouldConvertMetricThreshold(metricKey: string) {
  return metricKey === MONTHLY_TXN_COUNT_METRIC_KEY;
}

export function convertMonthlyThresholdByWindow(threshold: number, windowDays: number) {
  return round2((threshold * windowDays) / DAYS_PER_MONTH_BASE);
}

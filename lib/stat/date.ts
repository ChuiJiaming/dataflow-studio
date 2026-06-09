const SHANGHAI_OFFSET_HOURS = 8;
const SHANGHAI_OFFSET_MS = SHANGHAI_OFFSET_HOURS * 60 * 60 * 1000;

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function toDateOnlyString(value: Date | string) {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  return value.toISOString().slice(0, 10);
}

export function startOfShanghaiDay(value: Date | string) {
  const dateOnly = toDateOnlyString(value);
  return new Date(`${dateOnly}T00:00:00+08:00`);
}

export function endOfShanghaiDay(value: Date | string) {
  const dateOnly = toDateOnlyString(value);
  return new Date(`${dateOnly}T23:59:59.999+08:00`);
}

export function monthCountInclusive(start: Date | string, end: Date | string) {
  const startDate = toDateOnlyString(start);
  const endDate = toDateOnlyString(end);

  const startYear = Number(startDate.slice(0, 4));
  const startMonth = Number(startDate.slice(5, 7));
  const endYear = Number(endDate.slice(0, 4));
  const endMonth = Number(endDate.slice(5, 7));

  return Math.max(1, (endYear - startYear) * 12 + (endMonth - startMonth) + 1);
}

export function shanghaiDayKey(value: Date) {
  const shifted = new Date(value.getTime() + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  return `${year}-${month}-${day}`;
}

export function toShanghaiRunNo(now = new Date()) {
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  const hour = pad2(shifted.getUTCHours());
  const minute = pad2(shifted.getUTCMinutes());
  const second = pad2(shifted.getUTCSeconds());

  return `${year}${month}${day}${hour}${minute}${second}`;
}

export function asUtcDate(dateString: string) {
  return new Date(`${dateString}T00:00:00.000Z`);
}

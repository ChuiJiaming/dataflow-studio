import { APP_TIMEZONE } from "@/lib/stat/constants";

type DateTimeInput = string | number | Date | null | undefined;

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function partValue(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes) {
  return parts.find((part) => part.type === type)?.value;
}

export function formatDateTimeInAppTimezone(value: DateTimeInput, fallback = "-") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  const parts = dateTimeFormatter.formatToParts(date);
  const year = partValue(parts, "year");
  const month = partValue(parts, "month");
  const day = partValue(parts, "day");
  const hour = partValue(parts, "hour");
  const minute = partValue(parts, "minute");
  const second = partValue(parts, "second");

  if (!year || !month || !day || !hour || !minute || !second) {
    return fallback;
  }

  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

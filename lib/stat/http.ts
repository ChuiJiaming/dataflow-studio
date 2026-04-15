import { NextResponse } from "next/server";

import { toSerializable } from "@/lib/stat/serialization";

export function ok(data: unknown, init?: ResponseInit) {
  return NextResponse.json(
    {
      success: true,
      data: toSerializable(data),
    },
    init
  );
}

export function fail(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    {
      success: false,
      error: {
        message,
        details: details ? toSerializable(details) : undefined,
      },
    },
    { status }
  );
}

export function parseBigIntParam(rawValue: string, fieldName: string) {
  try {
    return BigInt(rawValue);
  } catch {
    throw new Error(`${fieldName} must be a valid integer`);
  }
}

export function parseBooleanQuery(rawValue: string | null) {
  if (rawValue === null) return undefined;
  if (rawValue === "true") return true;
  if (rawValue === "false") return false;
  return undefined;
}

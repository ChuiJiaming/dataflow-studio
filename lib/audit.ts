import { AuditAction, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { toSerializable } from "@/lib/stat/serialization";

type WriteAuditLogInput = {
  userId?: string | null;
  action: AuditAction;
  resourceType?: string | null;
  resourceId?: string | null;
  requestPayload?: unknown;
  request?: Request;
};

function pickIpAddress(request?: Request) {
  if (!request) {
    return null;
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || null;
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }

  return null;
}

function pickUserAgent(request?: Request) {
  if (!request) {
    return null;
  }

  const userAgent = request.headers.get("user-agent");
  if (!userAgent) {
    return null;
  }

  return userAgent.trim() || null;
}

export async function writeAuditLog(input: WriteAuditLogInput) {
  const userId = input.userId?.slice(0, 64) || null;
  const resourceType = input.resourceType?.slice(0, 64) || null;
  const resourceId = input.resourceId?.slice(0, 128) || null;
  const ip = pickIpAddress(input.request)?.slice(0, 64) || null;
  const userAgent = pickUserAgent(input.request)?.slice(0, 255) || null;

  try {
    const normalizedPayload =
      input.requestPayload === undefined
        ? undefined
        : (JSON.parse(
            JSON.stringify(toSerializable(input.requestPayload))
          ) as Prisma.InputJsonValue);

    await prisma.auditLog.create({
      data: {
        userId,
        action: input.action,
        resourceType,
        resourceId,
        requestPayload: normalizedPayload,
        ip,
        userAgent,
      },
    });
  } catch (primaryError) {
    const normalizedPayloadText =
      input.requestPayload === undefined
        ? null
        : JSON.stringify(toSerializable(input.requestPayload));

    try {
      await prisma.$executeRaw`
        INSERT INTO "audit_logs"
        ("user_id", "action", "resource_type", "resource_id", "request_payload", "ip", "user_agent")
        VALUES
        (${userId}, ${input.action}, ${resourceType}, ${resourceId}, ${normalizedPayloadText}::jsonb, ${ip}, ${userAgent})
      `;
      return;
    } catch (fallbackErrorWithUserAgent) {
      try {
        await prisma.$executeRaw`
          INSERT INTO "audit_logs"
          ("user_id", "action", "resource_type", "resource_id", "request_payload", "ip")
          VALUES
          (${userId}, ${input.action}, ${resourceType}, ${resourceId}, ${normalizedPayloadText}::jsonb, ${ip})
        `;
        return;
      } catch (fallbackErrorWithoutUserAgent) {
        // Auditing should not block business logic.
        console.error("[audit] Failed to write audit log", {
          primaryError,
          fallbackErrorWithUserAgent,
          fallbackErrorWithoutUserAgent,
        });
      }
    }
  }
}

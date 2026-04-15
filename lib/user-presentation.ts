import { createAvatar } from "@dicebear/core";
import * as bottts from "@dicebear/bottts";

export function getRoleLabel(code: string) {
  if (code === "ADMIN") {
    return "系统管理员";
  }
  if (code === "FUNDING_STAFF") {
    return "演示运营";
  }
  if (code === "SCHOOL_ADMIN" || code === "AUDITOR") {
    return "校级管理员";
  }
  if (code === "COLLEGE_ADMIN" || code === "COUNSELOR") {
    return "学院管理员";
  }
  return "校级管理员";
}

export function resolveRoleLabels(
  roleNames: string[] | undefined,
  roleCodes: string[] | undefined
) {
  if (roleCodes && roleCodes.length > 0) {
    if (roleCodes.includes("ADMIN")) {
      return ["系统管理员"];
    }
    if (roleCodes.includes("FUNDING_STAFF")) {
      return ["演示运营"];
    }
    if (roleCodes.includes("SCHOOL_ADMIN") || roleCodes.includes("AUDITOR")) {
      return ["校级管理员"];
    }
    if (roleCodes.includes("COLLEGE_ADMIN") || roleCodes.includes("COUNSELOR")) {
      return ["学院管理员"];
    }
    return ["校级管理员"];
  }

  if (roleNames && roleNames.length > 0) {
    if (roleNames.some((name) => /系统管理员|admin/i.test(name))) {
      return ["系统管理员"];
    }
    if (roleNames.some((name) => /演示运营|funding/i.test(name))) {
      return ["演示运营"];
    }
    if (roleNames.some((name) => /校级管理员|school/i.test(name))) {
      return ["校级管理员"];
    }
    if (roleNames.some((name) => /学院管理员|college/i.test(name))) {
      return ["学院管理员"];
    }
    return ["校级管理员"];
  }

  return [];
}

export function createBotttsAvatar(seedInput: string) {
  const seed = seedInput.trim() || "anonymous";

  return createAvatar(bottts, {
    seed,
    size: 128,
    scale: 92,
    backgroundColor: ["d1d4f9", "ffd5dc", "b6e3f4"],
  }).toDataUri();
}

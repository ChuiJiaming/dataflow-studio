import { RoleCode } from "@prisma/client";

export type SimplifiedRoleType =
  | "ADMIN"
  | "DEMO_OPERATOR"
  | "SCHOOL_ADMIN"
  | "COLLEGE_ADMIN";

export const DEMO_OPERATOR_ROLE_CODE = RoleCode.FUNDING_STAFF;
export const SCHOOL_ADMIN_ROLE_CODE = RoleCode.SCHOOL_ADMIN;
export const COLLEGE_ADMIN_ROLE_CODE = RoleCode.COLLEGE_ADMIN;

export function toStoredRoleCode(roleType: SimplifiedRoleType) {
  if (roleType === "ADMIN") {
    return RoleCode.ADMIN;
  }
  if (roleType === "DEMO_OPERATOR") {
    return DEMO_OPERATOR_ROLE_CODE;
  }
  if (roleType === "COLLEGE_ADMIN") {
    return COLLEGE_ADMIN_ROLE_CODE;
  }
  return SCHOOL_ADMIN_ROLE_CODE;
}

export function toSimplifiedRoleTypeFromCodes(
  roleCodes: Array<RoleCode | string | null | undefined>
): SimplifiedRoleType {
  if (roleCodes.some((roleCode) => roleCode === RoleCode.ADMIN)) {
    return "ADMIN";
  }
  if (roleCodes.some((roleCode) => roleCode === DEMO_OPERATOR_ROLE_CODE)) {
    return "DEMO_OPERATOR";
  }
  if (
    roleCodes.some(
      (roleCode) =>
        roleCode === SCHOOL_ADMIN_ROLE_CODE || roleCode === RoleCode.AUDITOR
    )
  ) {
    return "SCHOOL_ADMIN";
  }
  if (
    roleCodes.some(
      (roleCode) =>
        roleCode === COLLEGE_ADMIN_ROLE_CODE || roleCode === RoleCode.COUNSELOR
    )
  ) {
    return "COLLEGE_ADMIN";
  }
  return "SCHOOL_ADMIN";
}

export function simplifiedRoleLabel(roleType: SimplifiedRoleType) {
  if (roleType === "ADMIN") {
    return "系统管理员";
  }
  if (roleType === "DEMO_OPERATOR") {
    return "演示运营";
  }
  if (roleType === "COLLEGE_ADMIN") {
    return "学院管理员";
  }
  return "校级管理员";
}

export function roleDisplayNameFromStoredCode(roleCode: RoleCode) {
  if (roleCode === RoleCode.ADMIN) {
    return "系统管理员";
  }
  if (roleCode === DEMO_OPERATOR_ROLE_CODE) {
    return "演示运营";
  }
  if (roleCode === COLLEGE_ADMIN_ROLE_CODE || roleCode === RoleCode.COUNSELOR) {
    return "学院管理员";
  }
  if (roleCode === SCHOOL_ADMIN_ROLE_CODE || roleCode === RoleCode.AUDITOR) {
    return "校级管理员";
  }
  return roleCode;
}

export function isAllowedUserRoleCode(roleCode: RoleCode) {
  return (
    roleCode === RoleCode.ADMIN ||
    roleCode === DEMO_OPERATOR_ROLE_CODE ||
    roleCode === SCHOOL_ADMIN_ROLE_CODE ||
    roleCode === COLLEGE_ADMIN_ROLE_CODE
  );
}

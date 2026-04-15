"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { createBotttsAvatar, resolveRoleLabels } from "@/lib/user-presentation"
import { IconDotsVertical, IconKey, IconLogout, IconUserCircle } from "@tabler/icons-react"

export function NavUser({
  user,
}: {
  user: {
    name: string
    email: string
    loginType: "LOCAL" | "SSO" | "MIXED"
    stableId: string | null
    departmentCode: string | null
    departmentName: string | null
    identityType: string | null
    identityName: string | null
    canChangePassword: boolean
    avatar?: string
    roleNames?: string[]
    roleCodes?: string[]
  }
}) {
  const { isMobile } = useSidebar()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const isSsoUser = user.loginType === "SSO" || user.loginType === "MIXED"
  const stableIdText = user.stableId?.trim() || "-"
  const sidebarSubtext = isSsoUser ? `StableID：${stableIdText}` : user.email
  const detailIdentity = user.identityName?.trim() || user.identityType?.trim() || "未配置身份"
  const roles = useMemo(
    () => resolveRoleLabels(user.roleNames, user.roleCodes),
    [user.roleCodes, user.roleNames]
  )
  const generatedAvatar = useMemo(
    () => createBotttsAvatar(`${user.stableId || user.email}:${user.name}`),
    [user.email, user.name, user.stableId]
  )
  const avatarSrc = user.avatar || generatedAvatar

  const fallback = user.name
    .split("")
    .filter((char) => char.trim().length > 0)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "U"

  const handleSignOut = () => {
    window.location.href = "/api/logout"
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {!mounted ? (
          <SidebarMenuButton size="lg" className="aria-expanded:bg-muted">
            <Avatar className="size-9 rounded-lg">
              <AvatarImage src={avatarSrc} alt={user.name} />
              <AvatarFallback className="rounded-lg">{fallback}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs text-foreground/70">
                {sidebarSubtext}
              </span>
            </div>
            <IconDotsVertical className="ml-auto size-4" />
          </SidebarMenuButton>
        ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />
            }
          >
            <Avatar className="size-9 rounded-lg">
              <AvatarImage src={avatarSrc} alt={user.name} />
              <AvatarFallback className="rounded-lg">{fallback}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs text-foreground/70">
                {sidebarSubtext}
              </span>
            </div>
            <IconDotsVertical className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-start gap-3 px-1 py-2 text-left">
                  <Avatar className="size-11 rounded-xl">
                    <AvatarImage src={avatarSrc} alt={user.name} />
                    <AvatarFallback className="rounded-lg">{fallback}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 gap-0.5 text-left leading-tight">
                    <span className="truncate text-sm font-semibold">{user.name}</span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {isSsoUser ? `StableID：${stableIdText}` : user.email}
                    </span>
                    {isSsoUser ? (
                      <span className="truncate text-[11px] text-muted-foreground">
                        身份：{detailIdentity}
                      </span>
                    ) : null}
                    <span className="truncate text-[11px] text-muted-foreground">
                      {(roles.length > 0
                        ? roles.join(" / ")
                        : "未分配角色")}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link href="/dashboard/settings?tab=profile" />}>
                <IconUserCircle
                />
                个人信息
              </DropdownMenuItem>
              {user.canChangePassword ? (
                <DropdownMenuItem render={<Link href="/dashboard/settings?tab=password" />}>
                  <IconKey
                  />
                  修改密码
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut}>
              <IconLogout
              />
              退出登录
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

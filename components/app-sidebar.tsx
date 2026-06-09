"use client"

import * as React from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"

import { NavMain } from "@/components/nav-main"
import { NavSecondary } from "@/components/nav-secondary"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { canReadSystemConfigByRole, isCollegeRestrictedRole, resolveEffectiveAppRole } from "@/lib/role-scope"
import {
  IconBolt,
  IconAdjustmentsCog,
  IconBrandWechat,
  IconBook2,
  IconChecklist,
  IconChartHistogram,
  IconCpu,
  IconKey,
  IconLayoutDashboard,
  IconMessageChatbot,
  IconPlugConnected,
  IconShieldLock,
  IconSettings,
  IconUsersGroup,
  IconUserCog,
} from "@tabler/icons-react"

type SidebarUser = {
  name: string
  email: string
  loginType: "LOCAL" | "SSO" | "MIXED"
  stableId: string | null
  departmentCode: string | null
  departmentName: string | null
  identityType: string | null
  identityName: string | null
  canChangePassword: boolean
  roleNames: string[]
  roleCodes: string[]
}

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  user: SidebarUser
}

export function AppSidebar({ user, ...props }: AppSidebarProps) {
  const pathname = usePathname()
  const appRole = resolveEffectiveAppRole(user.roleCodes)
  const canViewAdminPanels = canReadSystemConfigByRole(appRole)
  const isCollegeAdmin = isCollegeRestrictedRole(appRole)

  function isActive(url: string) {
    if (url === "/dashboard/overview") {
      return pathname === "/dashboard" || pathname === "/dashboard/overview"
    }
    if (url === "/dashboard/runs") {
      return pathname === "/dashboard/runs" || pathname.startsWith("/dashboard/runs/")
    }
    return pathname === url
  }

  const navMain = [
    {
      title: "总览",
      url: "/dashboard/overview",
      icon: (
        <IconLayoutDashboard />
      ),
      isActive: isActive("/dashboard/overview"),
    },
    {
      title: "统计任务",
      url: "/dashboard/tasks",
      icon: (
        <IconChecklist />
      ),
      isActive: isActive("/dashboard/tasks"),
      hidden: isCollegeAdmin,
    },
    {
      title: "执行批次",
      url: "/dashboard/runs",
      icon: (
        <IconChartHistogram />
      ),
      isActive: isActive("/dashboard/runs"),
    },
    {
      title: "学生列表",
      url: "/dashboard/students",
      icon: (
        <IconUsersGroup />
      ),
      isActive: isActive("/dashboard/students"),
    },
    {
      title: "辅导员带班",
      url: "/dashboard/counselor-classes",
      icon: (
        <IconBook2 />
      ),
      isActive: isActive("/dashboard/counselor-classes"),
      hidden: isCollegeAdmin,
    },
    {
      title: "一卡通消费",
      url: "/dashboard/card-transactions",
      icon: (
        <IconChartHistogram />
      ),
      isActive: isActive("/dashboard/card-transactions"),
    },
  ].filter((item) => !item.hidden)

  const navSecondary = [
    {
      title: "助手技能",
      url: "/dashboard/assistant-skills",
      icon: (
        <IconBrandWechat />
      ),
      isActive: isActive("/dashboard/assistant-skills"),
    },
    {
      title: "对外接口",
      url: "/dashboard/api",
      icon: (
        <IconPlugConnected />
      ),
      isActive: isActive("/dashboard/api"),
    },
    {
      title: "安全审计",
      url: "/dashboard/audit",
      icon: (
        <IconShieldLock />
      ),
      isActive: isActive("/dashboard/audit"),
    },
  ]

  const navSystemConfig = [
    {
      title: "规则列表",
      url: "/dashboard/rules",
      icon: (
        <IconAdjustmentsCog />
      ),
      isActive: isActive("/dashboard/rules"),
    },
    {
      title: "用户管理",
      url: "/dashboard/users",
      icon: (
        <IconUserCog />
      ),
      isActive: isActive("/dashboard/users"),
    },
    {
      title: "模型配置",
      url: "/dashboard/model-config",
      icon: (
        <IconCpu />
      ),
      isActive: isActive("/dashboard/model-config"),
    },
    {
      title: "报告生成",
      url: "/dashboard/prompt-config",
      icon: (
        <IconBolt />
      ),
      isActive: isActive("/dashboard/prompt-config"),
    },
    {
      title: "智能助手",
      url: "/dashboard/assistant-config",
      icon: (
        <IconMessageChatbot />
      ),
      isActive: isActive("/dashboard/assistant-config"),
    },
    {
      title: "密钥管理",
      url: "/dashboard/api-management",
      icon: (
        <IconKey />
      ),
      isActive: isActive("/dashboard/api-management"),
    },
    {
      title: "高级配置",
      url: "/dashboard/advanced-config",
      icon: (
        <IconSettings />
      ),
      isActive: isActive("/dashboard/advanced-config"),
    },
  ]

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="sticky top-0 z-10 h-(--header-height) shrink-0 gap-0 border-b bg-sidebar p-0">
        <SidebarMenu className="h-full p-1">
          <SidebarMenuItem className="h-full">
            <SidebarMenuButton
              className="h-full data-[slot=sidebar-menu-button]:rounded-sm data-[slot=sidebar-menu-button]:px-2.5 data-[slot=sidebar-menu-button]:py-0!"
              render={<Link href="/dashboard/overview" />}
            >
              <Image
                src="/robot.png"
                alt="智能助手"
                width={20}
                height={20}
                className="size-5 rounded-sm object-cover"
                priority
              />
              <span className="text-sm font-semibold">精准资助服务系统</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navMain} canQuickCreate={!isCollegeAdmin} collegeQuickLabel="最新名单" />
        {canViewAdminPanels ? <NavSecondary items={navSystemConfig} label="系统配置" /> : null}
        {canViewAdminPanels ? <NavSecondary items={navSecondary} className="mt-auto" /> : null}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}

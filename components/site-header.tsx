"use client"

import { useMemo } from "react"
import { usePathname } from "next/navigation"

import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function SiteHeader() {
  const pathname = usePathname()
  const title = useMemo(() => {
    if (pathname === "/dashboard" || pathname === "/dashboard/overview") {
      return "系统总览"
    }
    if (pathname.startsWith("/dashboard/runs/")) {
      return "执行批次详情"
    }

    switch (pathname) {
      case "/dashboard/tasks":
        return "统计任务管理"
      case "/dashboard/runs":
        return "执行批次中心"
      case "/dashboard/users":
        return "用户管理"
      case "/dashboard/api":
        return "对外接口"
      case "/dashboard/assistant-skills":
        return "助手技能"
      case "/dashboard/settings":
        return "个人设置"
      case "/dashboard/audit":
        return "安全审计"
      case "/dashboard/students":
        return "学生列表"
      case "/dashboard/counselor-classes":
        return "辅导员带班信息"
      case "/dashboard/card-transactions":
        return "学生一卡通消费信息"
      case "/dashboard/rules":
        return "规则列表"
      case "/dashboard/model-config":
        return "模型配置"
      case "/dashboard/prompt-config":
        return "报告生成"
      case "/dashboard/assistant-config":
        return "智能助手"
      case "/dashboard/api-management":
        return "密钥管理"
      case "/dashboard/advanced-config":
        return "高级配置"
      default:
        return "系统总览"
    }
  }, [pathname])

  return (
    <header className="flex h-(--header-height) min-h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        <h1 className="text-base font-medium">{title}</h1>
      </div>
    </header>
  )
}

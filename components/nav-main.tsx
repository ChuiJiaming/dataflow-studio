"use client"

import Link from "next/link"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { IconCirclePlusFilled, IconMoonStars, IconSun } from "@tabler/icons-react"

export function NavMain({
  items,
  onQuickCreate,
  canQuickCreate = true,
  collegeQuickLabel = "最新名单",
}: {
  items: {
    title: string
    url: string
    icon?: React.ReactNode
    isActive?: boolean
  }[]
  onQuickCreate?: () => void
  canQuickCreate?: boolean
  collegeQuickLabel?: string
}) {
  const { resolvedTheme, setTheme } = useTheme()
  const isDarkMode = resolvedTheme === "dark"

  function handleToggleTheme() {
    setTheme(isDarkMode ? "light" : "dark")
  }

  return (
    <SidebarGroup>
      <SidebarGroupContent className="flex flex-col gap-2">
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-2">
            {canQuickCreate ? (
              <SidebarMenuButton
                tooltip="新建任务"
                size="default"
                className="h-9 min-w-8 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground duration-200 ease-linear hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground [&>svg]:size-[18px]"
                render={<Link href="/dashboard/tasks" />}
                onClick={onQuickCreate}
              >
                <IconCirclePlusFilled
                />
                <span>新建任务</span>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton
                tooltip={collegeQuickLabel}
                size="default"
                className="h-9 min-w-8 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground duration-200 ease-linear hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground [&>svg]:size-[18px]"
                render={<Link href="/dashboard/runs" />}
              >
                <IconCirclePlusFilled
                />
                <span>{collegeQuickLabel}</span>
              </SidebarMenuButton>
            )}
            <Button
              size="icon"
              className="size-9 rounded-lg group-data-[collapsible=icon]:opacity-0"
              variant="outline"
              onClick={handleToggleTheme}
              aria-label="主题切换"
              title="主题切换"
            >
              <IconSun className="dark:hidden" />
              <IconMoonStars className="hidden dark:block" />
              <span className="sr-only">主题切换</span>
            </Button>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarMenu className="mt-3 gap-2">
          {items.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                tooltip={item.title}
                size="default"
                className="h-10 rounded-xl border border-sidebar-border/70 bg-sidebar-accent/35 px-3.5 text-[15px] font-medium tracking-[0.01em] hover:border-sidebar-border hover:bg-sidebar-accent/60 data-[active=true]:border-sidebar-border data-[active=true]:bg-sidebar-ring/25 data-[active=true]:font-semibold [&>svg]:size-[18px]"
                render={<Link href={item.url} />}
                isActive={item.isActive}
              >
                {item.icon}
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

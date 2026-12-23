"use client";

import { type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import { useSidebarState } from "@/hooks/use-sidebar-state";

export function AppShell({
  children,
  mainClassName,
}: {
  children: ReactNode;
  mainClassName?: string;
}) {
  const { collapsed, toggle } = useSidebarState();

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <div className="hidden sm:flex">
        <AppSidebar
          collapsed={collapsed}
          onToggle={toggle}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader className="sm:hidden" />
        <main
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            mainClassName,
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

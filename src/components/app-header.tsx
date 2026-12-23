"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";

import { cn } from "@/lib/utils";
import { AppSidebar } from "@/components/app-sidebar";
import { RootCauseLogo } from "@/components/icons/root-cause";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

/** Solid top bar. Place it above the scrolling element, not inside it, so it never moves. */
export function AppHeader({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <header
      className={cn(
        "bg-background border-muted-foreground relative z-30 flex h-14 shrink-0 items-center gap-1 border-b px-2",
        className,
      )}
    >
      <Sheet
        open={open}
        onOpenChange={setOpen}
      >
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            className="text-muted-foreground hover:text-foreground size-10"
          >
            <Menu className="size-5" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="bg-background w-64 max-w-[80%] p-0"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Primary navigation, recent conversations, and account.
          </SheetDescription>
          <AppSidebar
            collapsed={false}
            showToggle={false}
            onNavigate={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <Link
        href="/chat"
        className="flex items-center gap-2 px-1 py-2"
      >
        <RootCauseLogo
          className="size-6 shrink-0"
          width={24}
          height={24}
        />
        <span className="text-base font-semibold tracking-tight whitespace-nowrap">
          Root Cause
        </span>
      </Link>
    </header>
  );
}

"use client";

import { AppShell } from "@/components/app-shell";
import { Thread } from "@/components/thread";
import { StreamProvider } from "@/providers/Stream";
import { ResearchFocusProvider } from "@/components/thread/research-context";
import { RequireSignIn } from "@/providers/Account";
import { Toaster } from "@/components/ui/sonner";
import React from "react";

export default function DemoPage(): React.ReactNode {
  return (
    <React.Suspense fallback={<div>Loading (layout)...</div>}>
      <Toaster />
      <AppShell>
        <RequireSignIn chat>
          <StreamProvider>
            <ResearchFocusProvider>
              <Thread />
            </ResearchFocusProvider>
          </StreamProvider>
        </RequireSignIn>
      </AppShell>
    </React.Suspense>
  );
}

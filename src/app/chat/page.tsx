"use client";

import { AppShell } from "@/components/app-shell";
import { Thread } from "@/components/thread";
import { StreamProvider } from "@/providers/Stream";
import { ResearchFocusProvider } from "@/components/thread/research-context";
import { RequireSignIn } from "@/providers/Account";
import { Toaster } from "@/components/ui/sonner";
import React from "react";
import { useQueryState } from "nuqs";

// A new chat is open to guests, who sign in when they ask. A saved thread is not.
function Chat() {
  const [threadId] = useQueryState("threadId");
  return (
    <RequireSignIn guest={!threadId}>
      <StreamProvider>
        <ResearchFocusProvider>
          <Thread />
        </ResearchFocusProvider>
      </StreamProvider>
    </RequireSignIn>
  );
}

export default function DemoPage(): React.ReactNode {
  return (
    <React.Suspense fallback={<div>Loading (layout)...</div>}>
      <Toaster />
      <AppShell>
        <Chat />
      </AppShell>
    </React.Suspense>
  );
}

"use client";

import { ExternalLink } from "lucide-react";
import { ReadOnlyAIMessage } from "@/components/thread/messages/read-only";
import { StageTimeline } from "@/components/thread/messages/stage-timeline";
import { ResearchFocusProvider } from "@/components/thread/research-context";
import { cachedTimelineFromTrace } from "@/hooks/use-stage-timeline";
import type { FeaturedQuery } from "@/lib/content";
import { cn } from "@/lib/utils";

interface FeaturedTabsProps {
  answer: FeaturedQuery["answer"];
  shareLinks: FeaturedQuery["shareLinks"];
}

const externalTabs = [
  { key: "chatgpt" as const, label: "ChatGPT" },
  { key: "claude" as const, label: "Claude" },
  { key: "grok" as const, label: "Grok" },
];

export function FeaturedTabs({ answer, shareLinks }: FeaturedTabsProps) {
  const timeline = cachedTimelineFromTrace(answer.research_trace);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between border-b-2 border-gray-500">
        <button
          className={cn(
            "px-2 py-2 text-sm font-medium whitespace-nowrap text-primary transition-colors sm:px-4",
          )}
        >
          Root Cause
        </button>

        {externalTabs.map(
          ({ key, label }) =>
            shareLinks[key] && (
              <a
                key={key}
                href={shareLinks[key]}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:px-4"
              >
                {label}
                <ExternalLink className="size-3" />
              </a>
            ),
        )}
      </div>

      <ResearchFocusProvider>
        <StageTimeline
          state={timeline}
          turn={0}
          defaultCollapsed
        />
        <ReadOnlyAIMessage
          message={answer}
          turn={0}
          timeline={timeline}
        />
      </ResearchFocusProvider>
    </div>
  );
}

import { ExternalLink, Lock } from "lucide-react";

import type { ArchiveLock } from "@/hooks/use-stage-timeline";
import { cn } from "@/lib/utils";

/** Stands in for a paid archive's text, which the backend never sends. */
export function LockedArchive({
  lock,
  className,
}: {
  lock: ArchiveLock;
  className?: string;
}) {
  return (
    <a
      href={lock.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "border-border bg-background/40 text-foreground/80 hover:text-foreground flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm transition-colors",
        className,
      )}
    >
      <Lock className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
      <span>Available on {lock.label}</span>
      <ExternalLink className="text-muted-foreground ml-auto h-3 w-3 shrink-0" />
    </a>
  );
}

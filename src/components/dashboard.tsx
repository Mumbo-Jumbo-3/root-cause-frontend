"use client";
import { type ReactNode } from "react";
import useSWRInfinite from "swr/infinite";
import { AppShell } from "./app-shell";
import { Button } from "./ui/button";
import { api } from "@/lib/api";

export function Dashboard({ children }: { children: ReactNode }) {
  return (
    <AppShell mainClassName="overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-16 pb-16 sm:px-7 sm:pt-12">
        {children}
      </div>
    </AppShell>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="bg-card/60 space-y-4 rounded-2xl border border-white/15 p-4 text-sm sm:p-6">
      <h2 className="text-xl font-medium tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function Stats({ items }: { items: Record<string, string | number> }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4">
      {Object.entries(items).map(([label, value]) => (
        <div key={label}>
          <dt className="text-foreground/75 text-sm">{label}</dt>
          <dd className="text-primary mt-1 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({ error }: { error: unknown }) {
  return error ? (
    <p
      className="text-muted-foreground text-sm"
      role="alert"
    >
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null;
}

type Page<T> = { items: T[]; next_cursor?: string | null };
export function usePages<T>(path: string, refreshInterval = 0) {
  const { data, error, mutate, isValidating, size, setSize } = useSWRInfinite<
    Page<T>
  >(
    (index: number, prev: Page<T> | null) =>
      index === 0
        ? path
        : prev?.next_cursor
          ? path + "?cursor=" + encodeURIComponent(prev.next_cursor)
          : null,
    (key: string) => api<Page<T>>(key),
    { refreshInterval },
  );
  const rows = data?.flatMap((page) => page.items) ?? [];
  const footer = error ? (
    <Notice error={error} />
  ) : !data ? (
    <p role="status">Loading…</p>
  ) : !rows.length ? (
    <p className="text-foreground/70">No activity yet.</p>
  ) : data.at(-1)?.next_cursor ? (
    <Button
      variant="outline"
      disabled={isValidating}
      onClick={() => setSize(size + 1)}
    >
      Load more
    </Button>
  ) : null;
  return { rows, footer, mutate };
}

export function dateLabel(value: string) {
  return new Date(value).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

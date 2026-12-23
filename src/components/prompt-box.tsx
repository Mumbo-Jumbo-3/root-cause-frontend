export function PromptBox({ prompt }: { prompt: string }) {
  return (
    <div className="border-border bg-muted/40 rounded-lg border px-4 py-3">
      <p className="text-foreground text-base font-medium">Prompt</p>
      <p className="text-muted-foreground mt-1 text-base leading-7">{prompt}</p>
    </div>
  );
}

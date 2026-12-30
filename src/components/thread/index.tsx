import { v4 as uuidv4 } from "uuid";
import { ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { useStreamContext } from "@/providers/Stream";
import { useState, FormEvent } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { AssistantMessage, AssistantMessageLoading } from "./messages/ai";
import { StageTimeline } from "./messages/stage-timeline";
import {
  cachedTimelineFromTrace,
  type StageTimelineState,
} from "@/hooks/use-stage-timeline";
import { HumanMessage } from "./messages/human";
import { DO_NOT_RENDER_ID_PREFIX } from "@/lib/ensure-tool-responses";
import type { Message } from "@/lib/agent-types";
import { RootCauseLogo } from "../icons/root-cause";
import { TooltipIconButton } from "./tooltip-icon-button";
import { ArrowDown, Copy, LoaderCircle, RefreshCw, Share } from "lucide-react";
import { useQueryState } from "nuqs";
import { useThreadScroll } from "./use-thread-scroll";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { useBalance } from "@/providers/Account";
import { usd, authedFetch } from "@/lib/api";
import { FeaturedShowcase } from "../featured/showcase";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

async function copyTextToClipboard(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to the textarea strategy for stricter mobile browsers.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.opacity = "0";

  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, value.length);

  try {
    const copied = document.execCommand("copy");
    if (!copied) throw new Error("Clipboard permission was denied");
  } finally {
    textarea.remove();
  }
}

function isShareCanceled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

// A guest's question, kept while they sign in (which may leave the page).
const DRAFT_KEY = "root-cause:draft";

interface ShareLink {
  threadId: string;
  url: string;
  // Questions asked after the link was last shared, which it does not show.
  newQuestions: number;
}

// GET reads the thread's link, POST shares the thread as it is now, DELETE revokes it.
async function requestShare(
  threadId: string,
  method: "GET" | "POST" | "DELETE",
): Promise<ShareLink | null> {
  const res = await authedFetch(
    `/api/threads/${encodeURIComponent(threadId)}/share`,
    { method },
  );
  if (method !== "POST" && res.status === 404) return null;
  if (!res.ok) throw new Error(`status ${res.status}`);
  if (method === "DELETE") return null;
  const body = (await res.json()) as {
    share_id: string;
    new_questions: number;
  };
  return {
    threadId,
    url: `${window.location.origin}/share/${body.share_id}`,
    newQuestions: body.new_questions,
  };
}

export function Thread() {
  const [threadId] = useQueryState("threadId");
  const [input, setInput] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [share, setShare] = useState<ShareLink | null>(null);
  const [nativeShareAvailable, setNativeShareAvailable] = useState(false);

  const stream = useStreamContext();
  const { ready, authenticated, login } = usePrivy();
  const { data: balance } = useBalance();

  useEffect(() => {
    if (!authenticated) return;
    const draft = sessionStorage.getItem(DRAFT_KEY);
    if (!draft) return;
    sessionStorage.removeItem(DRAFT_KEY);
    setInput(draft);
  }, [authenticated]);
  const messages = stream.messages;
  const isLoading = stream.isLoading;
  const stageTimeline = stream.stageTimeline;
  const hasStageEvents = stageTimeline.hasAny;
  const currentShare = share?.threadId === threadId ? share : null;
  const currentShareUrl = currentShare?.url ?? null;

  const lastError = useRef<string | undefined>(undefined);

  // The view never follows a streaming answer. Asking pins the new question to
  // the top; opening a saved thread pins its last question.
  const {
    scrollRef,
    contentRef,
    footerRef,
    spacerRef,
    isAtBottom,
    pinLastQuestion,
    scrollToBottom,
  } = useThreadScroll();
  const pinOnAsk = useRef(false);
  const seenThreadId = useRef<string | null | undefined>(undefined);
  const awaitingThread = useRef<{ stale: Message[] } | null>(null);
  useLayoutEffect(() => {
    if (threadId !== seenThreadId.current) {
      seenThreadId.current = threadId;
      // A thread this page just created by asking has nothing to load.
      awaitingThread.current =
        threadId && !isLoading ? { stale: messages } : null;
    }
    if (pinOnAsk.current) {
      if (pinLastQuestion("smooth")) pinOnAsk.current = false;
      return;
    }
    const awaiting = awaitingThread.current;
    if (awaiting && messages.length && messages !== awaiting.stale) {
      awaitingThread.current = null;
      pinLastQuestion("auto");
    }
  }, [threadId, messages, isLoading, pinLastQuestion]);

  useEffect(() => {
    setNativeShareAvailable(typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (!stream.error) {
      lastError.current = undefined;
      return;
    }
    try {
      const message = (stream.error as Error).message;
      if (!message || lastError.current === message) return;
      lastError.current = message;
      toast.error("An error occurred. Please try again.", {
        description: (
          <p>
            <strong>Error:</strong> <code>{message}</code>
          </p>
        ),
        richColors: true,
        closeButton: true,
      });
    } catch {
      // no-op
    }
  }, [stream.error]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (input.trim().length === 0 || isLoading || !ready) return;
    if (!authenticated) {
      sessionStorage.setItem(DRAFT_KEY, input);
      login();
      return;
    }

    const newHumanMessage: Message = {
      id: uuidv4(),
      type: "human",
      content: input,
    };

    pinOnAsk.current = true;
    stream.submit(
      { messages: [newHumanMessage] },
      {
        optimisticValues: (prev) => ({
          messages: [...(prev.messages ?? []), newHumanMessage],
        }),
      },
    );

    setInput("");
  };

  // Each open rereads the link, so the sheet always says what it leaves out.
  const handleShare = async () => {
    if (!threadId || sharing || isLoading) return;
    setSharing(true);
    try {
      const link =
        (await requestShare(threadId, "GET")) ??
        (await requestShare(threadId, "POST"));
      setShare(link);
      setShareSheetOpen(true);
    } catch (err) {
      toast.error("Could not create share link", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSharing(false);
    }
  };

  const handleUpdateShare = async () => {
    if (!threadId || sharing) return;
    setSharing(true);
    try {
      setShare(await requestShare(threadId, "POST"));
      toast.success("Link updated", {
        description: "It now shows the whole conversation.",
      });
    } catch (err) {
      toast.error("Could not update link", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSharing(false);
    }
  };

  const handleStopSharing = async () => {
    if (!threadId || sharing) return;
    setSharing(true);
    try {
      await requestShare(threadId, "DELETE");
      setShare(null);
      setShareSheetOpen(false);
      toast.success("Stopped sharing", {
        description: "Links to this conversation no longer work.",
      });
    } catch (err) {
      toast.error("Could not stop sharing", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSharing(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!currentShareUrl) return;

    try {
      await copyTextToClipboard(currentShareUrl);
      toast.success("Share link copied", { description: currentShareUrl });
    } catch (err) {
      toast.error("Link created, but copying failed", {
        description:
          err instanceof Error
            ? err.message
            : "Use the visible link to copy it manually.",
      });
    }
  };

  const handleNativeShare = async () => {
    if (!currentShareUrl || !nativeShareAvailable) return;

    try {
      await navigator.share({
        title: "Root Cause conversation",
        url: currentShareUrl,
      });
    } catch (err) {
      if (isShareCanceled(err)) return;
      toast.error("Link created, but sharing failed", {
        description:
          err instanceof Error ? err.message : "Try copying the link instead.",
      });
    }
  };

  const chatStarted = !!threadId || !!messages.length;

  return (
    <>
      {threadId && (
        // On phones this sits in the app header; on desktop, over the thread.
        <div className="fixed top-2.5 right-3 z-40 sm:absolute sm:top-2 sm:z-30">
          <TooltipIconButton
            tooltip="Share"
            tooltipClassName="text-base font-bold"
            variant="ghost"
            className="size-9 p-1.5"
            disabled={sharing || isLoading}
            onClick={handleShare}
          >
            {sharing ? (
              <LoaderCircle className="size-5 animate-spin" />
            ) : (
              <Share className="size-5" />
            )}
          </TooltipIconButton>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          ref={scrollRef}
          className={cn(
            "[&::-webkit-scrollbar-thumb]:bg-muted-foreground/30 absolute inset-0 overflow-y-scroll px-4 [scrollbar-gutter:stable_both-edges] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent",
            !chatStarted && "flex flex-col items-stretch justify-center",
            chatStarted &&
              "grid grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto]",
          )}
        >
          <div
            ref={contentRef}
            className={cn(
              "mx-auto flex w-full max-w-3xl flex-col gap-4",
              chatStarted && "pt-6 pb-16 sm:pt-8",
            )}
          >
            {(() => {
              const visible = messages.filter(
                (m) => !m.id?.startsWith(DO_NOT_RENDER_ID_PREFIX),
              );
              const lastHumanIdx = (() => {
                for (let i = visible.length - 1; i >= 0; i--) {
                  if (visible[i].type === "human") return i;
                }
                return -1;
              })();
              const assistantStartedAfterLastHuman =
                lastHumanIdx >= 0 &&
                visible
                  .slice(lastHumanIdx + 1)
                  .some((message) => message.type === "ai");
              const showFallbackLoader =
                isLoading && !assistantStartedAfterLastHuman && !hasStageEvents;
              const timelineCollapsed =
                assistantStartedAfterLastHuman || !isLoading;

              // Each turn shows its own trace: the live one for the latest
              // run in this session, otherwise the trace saved on its answer.
              const timelines = new Map<number, StageTimelineState>();
              let turn = -1;
              visible.forEach((message) => {
                if (message.type === "human") turn += 1;
                else if (
                  message.type === "ai" &&
                  message.research_trace &&
                  !timelines.has(turn)
                ) {
                  timelines.set(
                    turn,
                    cachedTimelineFromTrace(message.research_trace),
                  );
                }
              });
              const lastTurn = turn;
              if (hasStageEvents && lastHumanIdx >= 0) {
                timelines.set(lastTurn, stageTimeline);
              }

              const rendered: ReactNode[] = [];
              turn = -1;
              visible.forEach((message, index) => {
                if (message.type === "human") turn += 1;
                const timeline = timelines.get(turn) ?? null;
                rendered.push(
                  message.type === "human" ? (
                    <HumanMessage
                      key={message.id || `${message.type}-${index}`}
                      message={message}
                      isLoading={isLoading}
                      isFollowUp={index > 0}
                    />
                  ) : (
                    <AssistantMessage
                      key={message.id || `${message.type}-${index}`}
                      message={message}
                      isLoading={isLoading}
                      turn={turn}
                      timeline={timeline}
                      onShare={threadId ? handleShare : undefined}
                    />
                  ),
                );
                if (message.type === "human" && timeline) {
                  const isLive = turn === lastTurn && hasStageEvents;
                  rendered.push(
                    <StageTimeline
                      key={isLive ? "stage-timeline" : `stage-timeline-${turn}`}
                      state={timeline}
                      turn={turn}
                      defaultCollapsed={isLive ? timelineCollapsed : true}
                    />,
                  );
                }
              });
              return (
                <>
                  {rendered}
                  {stream.minimumBalance && (
                    <div
                      role="alert"
                      className="bg-card/60 border-muted-foreground flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                    >
                      <div>
                        <strong className="text-muted-foreground">
                          More credits needed
                        </strong>
                        <p className="text-sm">
                          You need {usd(stream.minimumBalance)} to start
                          research. You weren’t charged.
                        </p>
                      </div>
                      <Button asChild>
                        <Link href="/billing">Add credits</Link>
                      </Button>
                    </div>
                  )}
                  <AnimatePresence>
                    {showFallbackLoader && (
                      <motion.div
                        key="loading"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.2 } }}
                      >
                        <AssistantMessageLoading />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              );
            })()}
            {/* Room for the newest question to reach the top; -mt-4 undoes the gap. */}
            <div
              ref={spacerRef}
              aria-hidden
              className="-mt-4 shrink-0"
            />
          </div>
          <div
            ref={footerRef}
            className={cn(
              "bg-background flex flex-col items-center",
              chatStarted ? "sticky bottom-0 gap-8" : "gap-3 sm:gap-8",
            )}
          >
            {!chatStarted && (
              <div className="flex w-full max-w-3xl min-w-0 flex-col items-center gap-3 sm:gap-6">
                <div className="flex w-full min-w-0 flex-col items-center gap-2 sm:gap-3">
                  <RootCauseLogo
                    className="size-12 sm:size-16"
                    width={64}
                    height={64}
                  />
                  <h1 className="text-center text-xl font-bold tracking-tight text-balance sm:text-3xl">
                    Health knowledge from trusted sources.
                  </h1>
                  <p className="text-muted-foreground -mt-1 max-w-xl text-center text-sm text-balance sm:-mt-1.5 sm:text-lg">
                    Root Cause aggregates the opinions of 15 curated health
                    experts to answer your questions.
                  </p>
                </div>

                <div className="flex w-full min-w-0 flex-col items-center gap-2">
                  <h2 className="text-muted-foreground text-xs font-medium tracking-widest uppercase">
                    Real answers, with sources
                  </h2>
                  <FeaturedShowcase />
                </div>
              </div>
            )}

            {chatStarted && !isAtBottom && (
              <Button
                variant="outline"
                className="animate-in fade-in-0 zoom-in-95 absolute bottom-full left-1/2 mb-4 -translate-x-1/2"
                onClick={scrollToBottom}
              >
                <ArrowDown className="h-4 w-4" />
                <span>Scroll to bottom</span>
              </Button>
            )}

            <div
              className={cn(
                "bg-muted border-primary relative z-10 mx-auto w-full max-w-3xl rounded-2xl border-2 border-solid shadow-xs transition-all",
                chatStarted && "mb-8",
              )}
            >
              <form
                onSubmit={handleSubmit}
                className="mx-auto flex max-w-3xl flex-col"
              >
                <textarea
                  rows={1}
                  maxLength={8000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.metaKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      const el = e.target as HTMLElement | undefined;
                      const form = el?.closest("form");
                      form?.requestSubmit();
                    }
                  }}
                  placeholder="Your health question..."
                  className="field-sizing-content max-h-36 min-h-10 resize-none border-none bg-transparent px-3.5 pt-3.5 pb-1 leading-6 shadow-none ring-0 outline-none focus:ring-0 focus:outline-none"
                />

                <div className="flex items-center gap-6 p-2 pt-1">
                  {ready && !authenticated && (
                    <span className="text-muted-foreground px-2 text-sm">
                      New accounts get $1 in research credits
                    </span>
                  )}
                  {balance && (
                    <Link
                      href="/billing"
                      className="text-primary px-2 text-sm tabular-nums hover:underline"
                    >
                      {usd(balance.total_balance_usd)} available
                    </Link>
                  )}
                  {stream.isLoading ? (
                    <Button
                      key="stop"
                      onClick={() => stream.stop()}
                      className="ml-auto"
                    >
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      className="bg-primary ml-auto px-5 text-base font-bold shadow-md transition-all"
                      disabled={isLoading || !input.trim()}
                    >
                      Ask
                    </Button>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={shareSheetOpen && !!currentShareUrl}
        onOpenChange={setShareSheetOpen}
      >
        <DialogContent className="gap-5">
          <DialogHeader className="pr-12">
            <DialogTitle className="text-2xl font-bold">Share</DialogTitle>
            <DialogDescription>
              Anyone with this link can view this conversation at the point you
              shared it. Questions you ask later stay private unless you update
              the link.
            </DialogDescription>
          </DialogHeader>

          {!!currentShare?.newQuestions && (
            <div className="border-muted-foreground mx-4 flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
              <span>
                {currentShare.newQuestions === 1
                  ? "Your newest question isn't in this link."
                  : `Your ${currentShare.newQuestions} newest questions aren't in this link.`}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sharing}
                onClick={handleUpdateShare}
                className="border-muted-foreground"
              >
                <RefreshCw className="size-4" />
                Update link
              </Button>
            </div>
          )}

          <div className="px-4">
            <Input
              value={currentShareUrl ?? ""}
              readOnly
              className="border-muted-foreground font-mono text-xs sm:text-sm"
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>

          <DialogFooter className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              onClick={handleCopyShareUrl}
              className="w-full"
            >
              <Copy className="size-4" />
              Copy link
            </Button>
            {nativeShareAvailable && (
              <Button
                type="button"
                variant="outline"
                onClick={handleNativeShare}
                className="border-muted-foreground w-full"
              >
                <Share className="size-4" />
                Share
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={sharing}
              onClick={handleStopSharing}
              className="border-destructive-foreground hover:bg-destructive/20 w-full text-white hover:text-white sm:col-span-2"
            >
              Stop sharing
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

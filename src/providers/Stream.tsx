"use client";
import { usePrivy } from "@privy-io/react-auth";
import { useBalance } from "./Account";
import { authedFetch } from "@/lib/api";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { useQueryState } from "nuqs";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import { useThreads } from "./Thread";
import type { CitationRef, Message } from "@/lib/agent-types";
import {
  useStageTimeline,
  type PhaseEvent,
  type StageTimelineState,
} from "@/hooks/use-stage-timeline";

const STREAM_DEBUG = process.env.NEXT_PUBLIC_STREAM_DEBUG === "true";
const streamLog = (...args: unknown[]) => {
  if (STREAM_DEBUG) console.debug("[stream]", ...args);
};

export type StateType = { messages: Message[]; ui?: never[] };

type SubmitInput = {
  messages?: Message[] | Message;
  context?: Record<string, unknown>;
};

type SubmitOptions = {
  optimisticValues?: (prev: StateType) => StateType;
};

type ActiveRun = {
  runId: string;
  threadId: string | null;
};

interface AgentStream {
  minimumBalance?: string;
  messages: Message[];
  values: StateType;
  isLoading: boolean;
  error: Error | undefined;
  interrupt: undefined;
  submit: (input: SubmitInput, options?: SubmitOptions) => void;
  stop: () => void;
  getMessagesMetadata: (msg: Message) => undefined;
  setBranch: (branch: string) => void;
  stageTimeline: StageTimelineState;
}

const StreamContext = createContext<AgentStream | undefined>(undefined);

async function checkGraphStatus(apiUrl: string): Promise<boolean> {
  try {
    const res = await authedFetch(`${apiUrl}/info`, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

function normalizeInput(input: SubmitInput): {
  messages: Message[];
  context?: Record<string, unknown>;
} {
  let msgs: Message[] = [];
  if (Array.isArray(input.messages)) {
    msgs = input.messages;
  } else if (input.messages) {
    msgs = [input.messages];
  }
  return { messages: msgs, context: input.context };
}

interface SSEEvent {
  event: string;
  data: string;
}

function parseSSEBuffer(buffer: string): {
  events: SSEEvent[];
  remainder: string;
} {
  const events: SSEEvent[] = [];
  let remainder = buffer.replace(/\r\n/g, "\n");
  let idx: number;
  while ((idx = remainder.indexOf("\n\n")) !== -1) {
    const block = remainder.slice(0, idx);
    remainder = remainder.slice(idx + 2);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    events.push({ event: eventName, data: dataLines.join("\n") });
  }
  return { events, remainder };
}

function useAgentStream(config: {
  apiUrl: string;
  threadId: string | null;
  onThreadId: (id: string) => void;
  onThreadSaved: () => void;
}): AgentStream {
  const { apiUrl, threadId, onThreadId, onThreadSaved } = config;

  const { mutate: refreshBalance } = useBalance();
  const [blocked, setBlocked] = useState<{ id: string; minimum: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  const activeRunRef = useRef<ActiveRun | null>(null);
  const currentThreadIdRef = useRef<string | null>(threadId);
  const hydrationRequestIdRef = useRef(0);
  const stageTimeline = useStageTimeline();
  const resetTimeline = stageTimeline.reset;
  // The thread whose run produced the live timeline; other threads show saved traces.
  const timelineThreadIdRef = useRef<string | null>(null);

  const isActiveRunId = useCallback((runId: string) => {
    return activeRunRef.current?.runId === runId;
  }, []);

  const isCurrentRun = useCallback((runId: string, runThreadId: string) => {
    const activeRun = activeRunRef.current;
    return (
      activeRun?.runId === runId &&
      activeRun.threadId === runThreadId &&
      currentThreadIdRef.current === runThreadId
    );
  }, []);

  useEffect(() => {
    currentThreadIdRef.current = threadId;
    const activeRun = activeRunRef.current;
    if (activeRun?.threadId && threadId !== activeRun.threadId) {
      activeRunRef.current = null;
      abortRef.current?.abort();
      abortRef.current = null;
      setIsLoading(false);
    }
    if (threadId !== timelineThreadIdRef.current) {
      timelineThreadIdRef.current = null;
      resetTimeline();
    }
  }, [threadId, resetTimeline]);

  // Load message history when thread id changes
  useEffect(() => {
    const requestId = hydrationRequestIdRef.current + 1;
    hydrationRequestIdRef.current = requestId;

    if (!threadId || !/^[\w-]+$/.test(threadId)) {
      setMessages([]);
      return;
    }

    if (activeRunRef.current?.threadId === threadId) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await authedFetch(
          `${apiUrl}/threads/${encodeURIComponent(threadId)}/state`,
          {
            cache: "no-store",
          },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          values?: { messages?: Message[] };
        };
        if (
          !cancelled &&
          hydrationRequestIdRef.current === requestId &&
          activeRunRef.current?.threadId !== threadId &&
          currentThreadIdRef.current === threadId
        ) {
          setMessages(data.values?.messages ?? []);
        }
      } catch {
        // leave messages as-is
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, threadId]);

  const submit = useCallback(
    (input: SubmitInput, options?: SubmitOptions) => {
      const runId = uuidv4();

      setError(undefined);
      setBlocked(undefined);
      setIsLoading(true);
      stageTimeline.reset();
      hydrationRequestIdRef.current += 1;

      activeRunRef.current = { runId, threadId };

      // Optimistic update (e.g., show user's message immediately)
      if (options?.optimisticValues) {
        setMessages((prev) => {
          const next = options.optimisticValues!({ messages: prev });
          return next.messages;
        });
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const assistantId = uuidv4();
      let seenToken = false;
      // Claude streams cited answers as indexed text blocks; a block's citations
      // anchor where its text ends, i.e. when the next block starts.
      let streamText = "";
      const streamCitations: CitationRef[] = [];
      let pendingCitations: CitationRef[] = [];
      let currentBlock: number | undefined;
      const flushCitations = () => {
        for (const c of pendingCitations) {
          streamCitations.push({ ...c, offset: streamText.length });
        }
        pendingCitations = [];
      };

      (async () => {
        try {
          let id = threadId;
          const isNew = !id;
          if (!id) {
            // The backend creates it with the first run it accepts, so a
            // refused first message (402/409) leaves no empty thread behind.
            id = uuidv4();
            activeRunRef.current = { runId, threadId: id };
            currentThreadIdRef.current = id;
            // Before onThreadId, so the new thread keeps this run's live timeline.
            timelineThreadIdRef.current = id;
            onThreadId(id);
          } else {
            activeRunRef.current = { runId, threadId: id };
            currentThreadIdRef.current = id;
            timelineThreadIdRef.current = id;
          }

          const normalized = normalizeInput(input);

          const res = await authedFetch(`${apiUrl}/runs/stream`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ thread_id: id, input: normalized }),
            signal: controller.signal,
          });
          if (res.status === 402) {
            const { detail } = await res.json();
            if (isCurrentRun(runId, id)) {
              setBlocked({ id, minimum: detail.minimum_balance_usd });
              void refreshBalance();
            }
            return;
          }
          if (!res.ok || !res.body) {
            // e.g. 409 while another question of this user is still running.
            const detail = (await res.json().catch(() => null))?.detail;
            throw new Error(
              typeof detail === "string"
                ? detail
                : `stream error: ${res.status}`,
            );
          }
          if (isNew) onThreadSaved();

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const parsed = parseSSEBuffer(buffer);
            buffer = parsed.remainder;

            for (const evt of parsed.events) {
              if (!isCurrentRun(runId, id)) return;

              if (evt.event === "token") {
                const payload = JSON.parse(evt.data || "{}") as {
                  content?: string;
                  node?: string;
                  block?: number;
                  citations?: { document_index: number; cited_text: string }[];
                };
                if (payload.node !== "claude_synthesize") continue;
                if (payload.block !== currentBlock) {
                  flushCitations();
                  currentBlock = payload.block;
                }
                for (const c of payload.citations ?? []) {
                  pendingCitations.push({
                    offset: 0,
                    document_index: c.document_index,
                    quote: c.cited_text,
                  });
                }
                const chunk = payload.content ?? "";
                if (!chunk) continue;
                streamText += chunk;
                const streamed: Message = {
                  id: assistantId,
                  type: "ai",
                  content: streamText,
                  citations: [...streamCitations],
                };
                if (!seenToken) {
                  stageTimeline.answerStarted();
                  streamLog("first token", {
                    assistantId,
                    chars: chunk.length,
                  });
                }
                seenToken = true;
                setMessages((prev) => {
                  if (!isCurrentRun(runId, id)) return prev;
                  const last = prev[prev.length - 1];
                  if (last?.type === "ai" && last.id === assistantId) {
                    return [...prev.slice(0, -1), streamed];
                  }
                  return [...prev, streamed];
                });
              } else if (evt.event === "phase") {
                try {
                  const payload = JSON.parse(evt.data || "{}") as PhaseEvent;
                  streamLog("phase", payload);
                  if (payload.phase && payload.status) {
                    stageTimeline.applyPhase(payload);
                  }
                } catch (err) {
                  streamLog("phase parse error", err);
                }
              } else if (evt.event === "values") {
                const payload = JSON.parse(evt.data || "{}") as {
                  messages?: Message[];
                };
                streamLog("values", { messages: payload.messages?.length });
                if (payload.messages && isCurrentRun(runId, id)) {
                  setMessages(payload.messages);
                  void refreshBalance();
                }
              } else if (evt.event === "error") {
                const payload = JSON.parse(evt.data || "{}") as {
                  error?: string;
                };
                streamLog("error", payload);
                throw new Error(payload.error || "stream error");
              }
            }
          }
        } catch (err) {
          if (isActiveRunId(runId) && (err as Error).name !== "AbortError") {
            setError(err as Error);
          }
        } finally {
          if (isActiveRunId(runId)) {
            activeRunRef.current = null;
            if (abortRef.current === controller) abortRef.current = null;
            setIsLoading(false);
          }
        }
      })();
    },
    [
      refreshBalance,
      apiUrl,
      threadId,
      onThreadId,
      onThreadSaved,
      stageTimeline,
      isActiveRunId,
      isCurrentRun,
    ],
  );

  const stop = useCallback(() => {
    activeRunRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  }, []);

  return {
    messages,
    minimumBalance: blocked?.id === threadId ? blocked.minimum : undefined,
    values: { messages },
    isLoading,
    error,
    interrupt: undefined,
    submit,
    stop,
    getMessagesMetadata: () => undefined,
    setBranch: () => {},
    stageTimeline: stageTimeline.state,
  };
}

function StreamSession({
  children,
  apiUrl,
}: {
  children: ReactNode;
  apiUrl: string;
}) {
  const [threadId, setThreadId] = useQueryState("threadId");
  const { refreshThreads } = useThreads();

  const onThreadId = useCallback(
    (id: string) => void setThreadId(id),
    [setThreadId],
  );
  // Called once the run is accepted, which commits the new thread.
  const onThreadSaved = useCallback(() => {
    refreshThreads({ force: true, silent: true }).catch(console.error);
  }, [refreshThreads]);

  const stream = useAgentStream({
    apiUrl,
    threadId,
    onThreadId,
    onThreadSaved,
  });

  const { authenticated } = usePrivy();
  useEffect(() => {
    // The check needs a session; a guest has nothing to connect to yet.
    if (!authenticated) return;
    checkGraphStatus(apiUrl).then((ok) => {
      if (!ok) {
        toast.error("Failed to connect to the agent server", {
          description: () => (
            <p>
              Please ensure the backend is running at <code>{apiUrl}</code>.
            </p>
          ),
          duration: 10000,
          richColors: true,
          closeButton: true,
        });
      }
    });
  }, [apiUrl, authenticated]);

  return (
    <StreamContext.Provider value={stream}>{children}</StreamContext.Provider>
  );
}

export const StreamProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const apiUrl = "/api";

  return <StreamSession apiUrl={apiUrl}>{children}</StreamSession>;
};

export const useStreamContext = (): AgentStream => {
  const context = useContext(StreamContext);
  if (context === undefined) {
    throw new Error("useStreamContext must be used within a StreamProvider");
  }
  return context;
};

export default StreamContext;

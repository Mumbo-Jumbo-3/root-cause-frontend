import { useCallback, useEffect, useRef, useState } from "react";

// Space left between a pinned question and the top of the view.
const TOP_GAP = 24;

/**
 * Scrolling for a thread that never follows a streaming answer: the newest
 * question can be pinned to the top of the view, and the answer then fills in
 * below it while the reader scrolls at their own pace.
 *
 * Questions are found by their `data-question` attribute. The spacer, the last
 * child of the content, adds room below the newest question until its answer
 * is tall enough for the question to reach the top.
 */
export function useThreadScroll() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const lastQuestion = useCallback(() => {
    const questions =
      scrollRef.current?.querySelectorAll<HTMLElement>("[data-question]");
    return questions?.length ? questions[questions.length - 1] : null;
  }, []);

  const questionTop = useCallback((question: HTMLElement) => {
    const scroller = scrollRef.current!;
    return (
      question.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop -
      TOP_GAP
    );
  }, []);

  const fit = useCallback(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    const spacer = spacerRef.current;
    if (!scroller || !content || !spacer) return;
    const question = lastQuestion();
    const current = spacer.offsetHeight;
    let needed = 0;
    if (question) {
      const natural = content.offsetHeight - current;
      const footer = footerRef.current?.offsetHeight ?? 0;
      needed = Math.max(
        0,
        Math.ceil(
          questionTop(question) + scroller.clientHeight - footer - natural,
        ),
      );
    }
    if (needed !== current) spacer.style.height = `${needed}px`;
    setIsAtBottom(
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 8,
    );
  }, [lastQuestion, questionTop]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(fit);
    for (const el of [scroller, contentRef.current, footerRef.current]) {
      if (el) observer.observe(el);
    }
    const onScroll = () =>
      setIsAtBottom(
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 8,
      );
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [fit]);

  /** Scroll the newest question to the top of the view. False if none yet. */
  const pinLastQuestion = useCallback(
    (behavior: ScrollBehavior) => {
      const question = lastQuestion();
      if (!question || !scrollRef.current) return false;
      fit();
      scrollRef.current.scrollTo({
        top: Math.max(0, questionTop(question)),
        behavior,
      });
      return true;
    },
    [fit, lastQuestion, questionTop],
  );

  const scrollToBottom = useCallback(() => {
    const scroller = scrollRef.current;
    scroller?.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  }, []);

  return {
    scrollRef,
    contentRef,
    footerRef,
    spacerRef,
    isAtBottom,
    pinLastQuestion,
    scrollToBottom,
  };
}

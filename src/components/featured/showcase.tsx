"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion, type Variants } from "framer-motion";
import type { FeaturedQueryMeta } from "@/lib/content";
import { FeaturedCard } from "./card";
import { FeaturedCardSkeleton } from "./card-skeleton";

const DRIFT_PX_PER_SEC = 30;
// Drift resumes this long after the last touch, swipe, click or hover.
const IDLE_RESUME_MS = 2000;
// A scroll is "done" when no scroll event arrives for this long.
const SCROLL_IDLE_MS = 140;
// Copies of the list rendered side by side; the middle one is "home" and the
// rest are runway so swipes and arrows can loop without hitting an edge.
const COPIES = 5;
const SKELETON_COUNT = 6;

export function FeaturedShowcase() {
  const arrowVariants: Variants = {
    idle: { scale: 1 },
    hover: {
      scale: 1.12,
      transition: { type: "spring", stiffness: 500, damping: 28 },
    },
    tap: {
      scale: 0.92,
      transition: { type: "spring", stiffness: 700, damping: 22 },
    },
  };
  const [items, setItems] = useState<FeaturedQueryMeta[]>([]);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotionRef = useRef(false);
  // Imperative arrow handler, installed by the scroll effect below.
  const stepRef = useRef<(dir: 1 | -1) => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/featured", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((data: FeaturedQueryMeta[]) => {
        if (!cancelled) setItems(data);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = () => {
      reducedMotionRef.current = mq.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const n = items.length;
    if (!scroller || n === 0) return;

    const homeStart = n * Math.floor(COPIES / 2);
    const cards = () => Array.from(scroller.children) as HTMLElement[];
    const centerOf = (el: HTMLElement) => el.offsetLeft + el.offsetWidth / 2;
    const scrollToCenter = (el: HTMLElement) =>
      centerOf(el) - scroller.clientWidth / 2;
    const viewCenter = () => scroller.scrollLeft + scroller.clientWidth / 2;
    const period = () => {
      const c = cards();
      const a = c[homeStart];
      const b = c[homeStart + n];
      return a && b ? b.offsetLeft - a.offsetLeft : 0;
    };
    const behavior = (): ScrollBehavior =>
      reducedMotionRef.current ? "auto" : "smooth";

    let touching = false;
    let hovering = false;
    let focused = false;
    let resumeAt = 0;
    // Set by touch, horizontal wheel and arrows: the next resting position
    // should snap a card to center. Drift and focus scrolling don't snap.
    let userScrolled = false;
    // Card index an arrow press is gliding to, so rapid presses chain.
    let pendingIndex: number | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let raf = 0;
    let last = performance.now();
    let accum = 0;

    const bump = () => {
      resumeAt = performance.now() + IDLE_RESUME_MS;
    };

    // Jump by whole copies (visually identical) to stay in the home copy.
    const normalize = () => {
      const p = period();
      const home = cards()[homeStart];
      if (p <= 0 || !home) return;
      const lo = scrollToCenter(home) - p / 2;
      let sl = scroller.scrollLeft;
      while (sl < lo) sl += p;
      while (sl >= lo + p) sl -= p;
      if (Math.abs(sl - scroller.scrollLeft) > 0.5) scroller.scrollLeft = sl;
      accum = scroller.scrollLeft;
    };

    const nearestIndex = () => {
      const vc = viewCenter();
      let best = 0;
      let bestDist = Infinity;
      cards().forEach((el, i) => {
        const d = Math.abs(centerOf(el) - vc);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    };

    const onIdle = () => {
      idleTimer = null;
      if (touching) return;
      pendingIndex = null;
      if (userScrolled) {
        userScrolled = false;
        const el = cards()[nearestIndex()];
        if (el && Math.abs(scrollToCenter(el) - scroller.scrollLeft) > 1) {
          bump();
          scroller.scrollTo({ left: scrollToCenter(el), behavior: behavior() });
          return; // normalize after the snap glide settles
        }
      }
      normalize();
    };

    const scheduleIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(onIdle, SCROLL_IDLE_MS);
    };

    const isDrifting = () =>
      !reducedMotionRef.current &&
      !touching &&
      !hovering &&
      !focused &&
      pendingIndex === null &&
      performance.now() >= resumeAt;

    const onScroll = () => {
      // Drift scrolls every frame; only real scrolls count toward idle.
      if (isDrifting() && Math.abs(scroller.scrollLeft - accum) < 2) return;
      if (userScrolled || touching) bump();
      scheduleIdle();
    };

    const onTouchStart = () => {
      touching = true;
      userScrolled = true;
      pendingIndex = null;
      bump();
      if (idleTimer) clearTimeout(idleTimer);
    };
    const onTouchEnd = () => {
      touching = false;
      bump();
      scheduleIdle();
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        userScrolled = true;
        pendingIndex = null;
        bump();
      }
    };
    const onFocusIn = () => {
      focused = true;
    };
    const onFocusOut = () => {
      focused = false;
      bump();
    };
    const onPointerEnter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") hovering = true;
    };
    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      hovering = false;
      bump();
    };

    stepRef.current = (dir) => {
      bump();
      userScrolled = false;
      if (idleTimer) clearTimeout(idleTimer);
      let target: number;
      if (pendingIndex !== null) {
        target = pendingIndex + dir;
      } else {
        // The closest card whose center is on the arrow's side of center.
        const vc = viewCenter();
        const list = cards();
        const idx =
          dir === 1
            ? list.findIndex((el) => centerOf(el) > vc + 1)
            : list.findLastIndex((el) => centerOf(el) < vc - 1);
        target = idx === -1 ? nearestIndex() + dir : idx;
      }
      // Keep the target inside the runway, shifting by a whole copy if not.
      const p = period();
      if (p > 0) {
        while (target < n) {
          scroller.scrollLeft += p;
          target += n;
        }
        while (target >= (COPIES - 1) * n) {
          scroller.scrollLeft -= p;
          target -= n;
        }
      }
      accum = scroller.scrollLeft;
      const el = cards()[target];
      if (!el) return;
      pendingIndex = target;
      scroller.scrollTo({ left: scrollToCenter(el), behavior: behavior() });
      scheduleIdle();
    };

    // Start with the home copy's first card centered.
    const home = cards()[homeStart];
    if (home) scroller.scrollLeft = scrollToCenter(home);
    accum = scroller.scrollLeft;

    const wrapper = scroller.parentElement;
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", scheduleIdle);
    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchend", onTouchEnd, { passive: true });
    scroller.addEventListener("touchcancel", onTouchEnd, { passive: true });
    scroller.addEventListener("wheel", onWheel, { passive: true });
    scroller.addEventListener("focusin", onFocusIn);
    scroller.addEventListener("focusout", onFocusOut);
    wrapper?.addEventListener("pointerenter", onPointerEnter);
    wrapper?.addEventListener("pointerleave", onPointerLeave);

    const ro = new ResizeObserver(() => {
      if (!isDrifting()) return;
      normalize();
    });
    ro.observe(scroller);

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (isDrifting()) {
        accum += DRIFT_PX_PER_SEC * dt;
        scroller.scrollLeft = accum;
        const p = period();
        const home = cards()[homeStart];
        if (p > 0 && home && accum >= scrollToCenter(home) + p / 2) {
          accum -= p;
          scroller.scrollLeft = accum;
        }
      } else {
        accum = scroller.scrollLeft;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      if (idleTimer) clearTimeout(idleTimer);
      ro.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", scheduleIdle);
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", onTouchEnd);
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("focusin", onFocusIn);
      scroller.removeEventListener("focusout", onFocusOut);
      wrapper?.removeEventListener("pointerenter", onPointerEnter);
      wrapper?.removeEventListener("pointerleave", onPointerLeave);
      stepRef.current = () => {};
    };
  }, [items.length]);

  const isLoading = items.length === 0;

  return (
    <div className="flex w-full max-w-3xl flex-col items-center">
      <div className="relative w-full">
        <div
          ref={scrollerRef}
          className="relative flex w-full min-w-0 gap-3 overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_82%,transparent_100%)] py-1 [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_82%,transparent_100%)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {isLoading
            ? Array.from({ length: SKELETON_COUNT }).map((_, i) => (
                <motion.div
                  key={`skel-${i}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="shrink-0 basis-[48%] sm:basis-[42%] lg:basis-[30%]"
                >
                  <FeaturedCardSkeleton />
                </motion.div>
              ))
            : Array.from({ length: COPIES }, () => items)
                .flat()
                .map((meta, i) => (
                  <motion.div
                    key={`${meta.slug}-${i}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25 }}
                    className="shrink-0 basis-[48%] sm:basis-[42%] lg:basis-[30%]"
                  >
                    <FeaturedCard meta={meta} />
                  </motion.div>
                ))}
        </div>

        <motion.button
          onClick={() => stepRef.current(-1)}
          disabled={isLoading}
          variants={arrowVariants}
          initial="idle"
          animate="idle"
          whileHover={isLoading ? "idle" : "hover"}
          whileTap={isLoading ? "idle" : "tap"}
          className="text-muted-foreground border-muted-foreground hover:border-primary hover:text-primary focus-visible:ring-primary bg-background disabled:hover:border-muted-foreground disabled:hover:text-muted-foreground absolute inset-y-0 left-1 z-10 flex w-14 items-center justify-center rounded-3xl border-2 transition-[box-shadow,border-color,color,opacity] duration-200 hover:shadow-[0_0_18px_2px_rgb(94_227_140_/_0.35)] focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default disabled:opacity-40 disabled:hover:shadow-none"
          aria-label="Previous"
        >
          <ChevronLeft
            className="size-7"
            strokeWidth={2.5}
          />
        </motion.button>

        <motion.button
          onClick={() => stepRef.current(1)}
          disabled={isLoading}
          variants={arrowVariants}
          initial="idle"
          animate="idle"
          whileHover={isLoading ? "idle" : "hover"}
          whileTap={isLoading ? "idle" : "tap"}
          className="text-muted-foreground border-muted-foreground hover:border-primary hover:text-primary focus-visible:ring-primary bg-background disabled:hover:border-muted-foreground disabled:hover:text-muted-foreground absolute inset-y-0 right-1 z-10 flex w-14 items-center justify-center rounded-3xl border-2 transition-[box-shadow,border-color,color,opacity] duration-200 hover:shadow-[0_0_18px_2px_rgb(94_227_140_/_0.35)] focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default disabled:opacity-40 disabled:hover:shadow-none"
          aria-label="Next"
        >
          <ChevronRight
            className="size-7"
            strokeWidth={2.5}
          />
        </motion.button>
      </div>
    </div>
  );
}

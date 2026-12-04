"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Fades its content up the first time it scrolls into view. Content is fully visible until
 * the script runs and whenever reduced motion is requested, so nothing can stay hidden.
 * Only opacity and transform change, so there is no layout shift.
 */
export function Reveal({
  as: Tag = "div",
  stagger = false,
  className,
  children,
}: {
  as?: ElementType;
  stagger?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<"idle" | "pending" | "in">("idle");

  useEffect(() => {
    const node = ref.current;
    if (!node || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    // Already on screen at load: leave it alone rather than flash it out and back in.
    if (node.getBoundingClientRect().top < window.innerHeight * 0.9) return;
    setPhase("pending");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPhase("in");
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const classes = ["reveal", stagger && "reveal--stagger", className].filter(Boolean).join(" ");
  return (
    <Tag ref={ref} className={classes} data-reveal={phase === "idle" ? undefined : phase}>
      {children}
    </Tag>
  );
}

/** Counts up to a real value once it is known. Purely presentational: ends on the exact value. */
export function CountUp({ value, durationMs = 700 }: { value: number; durationMs?: number }) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (prefersReducedMotion() || value <= 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);

  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

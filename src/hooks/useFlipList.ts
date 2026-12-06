import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { Flip, gsap } from "@/lib/motion";

export function useFlipList(container: RefObject<HTMLElement | null>, signature: string, enterFrom: gsap.TweenVars = { autoAlpha: 0, y: -10 }) {
  const snapshot = useRef<Flip.FlipState | null>(null);
  const last = useRef(signature);
  const ready = useRef(false);

  if (container.current && signature !== last.current) {
    snapshot.current = Flip.getState(container.current.querySelectorAll(":scope > [data-flip-id]"));
  }

  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    if (!ready.current) {
      ready.current = true;
      last.current = signature;
      return;
    }
    if (signature === last.current || !snapshot.current) {
      last.current = signature;
      return;
    }
    last.current = signature;
    const targets = el.querySelectorAll(":scope > [data-flip-id]");
    Flip.from(snapshot.current, {
      targets,
      duration: 0.45,
      ease: "settle",
      nested: true,
      prune: true,
      onEnter: (els) => gsap.fromTo(els, enterFrom, { autoAlpha: 1, y: 0, x: 0, duration: 0.45, ease: "settle", clearProps: "transform" }),
    });
    snapshot.current = null;
  }, [signature, container, enterFrom]);
}

export function exitRow(el: Element | null | undefined) {
  if (!el) return Promise.resolve();
  return new Promise<void>((resolve) => {
    gsap.to(el, { autoAlpha: 0, x: 16, duration: 0.22, ease: "power2.in", onComplete: resolve });
  });
}

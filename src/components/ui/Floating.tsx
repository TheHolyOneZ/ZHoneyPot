import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { gsap } from "@/lib/motion";
import { cn } from "@/lib/cn";

export type Anchor = RefObject<HTMLElement | null> | { x: number; y: number };

interface Props {
  open: boolean;
  anchor: Anchor;
  onClose: () => void;
  align?: "start" | "end" | "center";
  side?: "bottom" | "top";
  gap?: number;
  matchWidth?: boolean;
  className?: string;
  children: ReactNode;
  role?: string;
  id?: string;
  panelRef?: RefObject<HTMLDivElement | null>;
  interactive?: boolean;
  onMouseDown?: (e: React.MouseEvent) => void;
}

function anchorRect(anchor: Anchor) {
  if ("current" in anchor) return anchor.current?.getBoundingClientRect() ?? null;
  return new DOMRect(anchor.x, anchor.y, 0, 0);
}

export function Floating({
  open,
  anchor,
  onClose,
  align = "start",
  side = "bottom",
  gap = 6,
  matchWidth,
  className,
  children,
  role,
  id,
  panelRef,
  interactive = true,
  onMouseDown,
}: Props) {
  const [mounted, setMounted] = useState(open);
  const [style, setStyle] = useState<CSSProperties>({ left: -9999, top: -9999 });
  const local = useRef<HTMLDivElement>(null);
  const panel = panelRef ?? local;
  const placedSide = useRef(side);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useLayoutEffect(() => {
    if (!mounted || !panel.current) return;
    const place = () => {
      const r = anchorRect(anchor);
      const el = panel.current;
      if (!r || !el) return;
      const w = matchWidth ? Math.max(r.width, el.offsetWidth) : el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let s = side;
      if (s === "bottom" && r.bottom + gap + h > vh - 8 && r.top - gap - h > 8) s = "top";
      if (s === "top" && r.top - gap - h < 8 && r.bottom + gap + h < vh - 8) s = "bottom";
      placedSide.current = s;
      let left = align === "start" ? r.left : align === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
      left = Math.min(Math.max(8, left), vw - w - 8);
      const top = s === "bottom" ? r.bottom + gap : r.top - gap - h;
      setStyle({ left, top, minWidth: matchWidth ? r.width : undefined });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [mounted, anchor, align, side, gap, matchWidth, panel]);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!mounted || !el) return;
    const fromY = placedSide.current === "bottom" ? -6 : 6;
    if (open) {
      gsap.fromTo(
        el,
        { autoAlpha: 0, y: fromY, scale: 0.97, transformOrigin: placedSide.current === "bottom" ? "50% 0%" : "50% 100%" },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.2, ease: "settle", overwrite: true },
      );
      const items = el.querySelectorAll("[data-float-item]");
      if (items.length) gsap.fromTo(items, { autoAlpha: 0, y: fromY / 2 }, { autoAlpha: 1, y: 0, duration: 0.22, stagger: 0.012, ease: "settle" });
    } else {
      gsap.to(el, { autoAlpha: 0, y: fromY / 2, scale: 0.985, duration: 0.12, ease: "power2.in", overwrite: true, onComplete: () => setMounted(false) });
    }
  }, [open, mounted, panel]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t)) return;
      if ("current" in anchor && anchor.current?.contains(t)) return;
      onClose();
    };
    const onScroll = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onBlur = () => onClose();
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [open, anchor, onClose, panel]);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={panel}
      id={id}
      role={role}
      onMouseDown={onMouseDown}
      style={style}
      className={cn(
        "invisible fixed z-[60] rounded-md border border-line bg-surface shadow-pop",
        !interactive && "pointer-events-none",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: "default" | "danger";
  width?: string;
}

export function Dialog({ open, onClose, title, children, footer, tone = "default", width = "max-w-md" }: DialogProps) {
  const [mounted, setMounted] = useState(open);
  const overlay = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      restoreFocus.current = document.activeElement as HTMLElement | null;
      setMounted(true);
    }
  }, [open]);

  useGSAP(
    () => {
      if (!mounted || !overlay.current || !panel.current) return;
      if (open) {
        gsap
          .timeline()
          .fromTo(overlay.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.18, ease: "power1.out" })
          .fromTo(
            panel.current,
            { autoAlpha: 0, y: 18, scale: 0.97 },
            { autoAlpha: 1, y: 0, scale: 1, duration: 0.38, ease: "lift" },
            "<0.02",
          );
        const focusable =
          panel.current.querySelector<HTMLElement>("[data-autofocus]") ??
          panel.current.querySelector<HTMLElement>("button:not([disabled])");
        focusable?.focus();
      } else {
        gsap
          .timeline({
            onComplete: () => {
              setMounted(false);
              restoreFocus.current?.focus?.();
            },
          })
          .to(panel.current, { autoAlpha: 0, y: 10, scale: 0.985, duration: 0.15, ease: "power2.in" })
          .to(overlay.current, { autoAlpha: 0, duration: 0.15, ease: "power1.in" }, "<0.04");
      }
    },
    { dependencies: [open, mounted] },
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "Tab" && panel.current) {
        const items = Array.from(
          panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, select, textarea, [tabindex='0']"),
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div ref={overlay} className="invisible absolute inset-0 bg-[rgb(8_9_7/0.62)]" onMouseDown={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          "invisible relative w-full rounded-lg border bg-surface shadow-pop",
          tone === "danger" ? "border-sting/40" : "border-line",
          width,
        )}
      >
        <div className="px-6 pb-2 pt-5">
          <h2 id={titleId} className={cn("heading text-[26px]", tone === "danger" && "text-sting-text")}>
            {title}
          </h2>
        </div>
        {children && <div className="px-6 pb-5 text-ui leading-relaxed text-ink-2">{children}</div>}
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  busy?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  busy,
}: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      tone={tone}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy} data-autofocus>
            {cancelLabel}
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} busy={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}

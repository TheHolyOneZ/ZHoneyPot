import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Floating } from "./Floating";

export function Tooltip({
  label,
  children,
  side = "top",
  align = "center",
  delay = 350,
}: {
  label: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  delay?: number;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  return (
    <>
      <span
        ref={anchor}
        className="inline-flex"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onMouseDown={hide}
      >
        {children}
      </span>
      <Floating
        open={open}
        anchor={anchor}
        onClose={hide}
        side={side}
        align={align}
        interactive={false}
        role="tooltip"
        className="max-w-[320px] rounded-sm border-line-strong bg-raised px-2.5 py-1.5 text-[12px] font-medium leading-snug text-ink shadow-pop"
      >
        {label}
      </Floating>
    </>
  );
}

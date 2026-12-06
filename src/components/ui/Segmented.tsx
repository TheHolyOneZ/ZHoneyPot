import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { gsap } from "@/lib/motion";
import { cn } from "@/lib/cn";

interface Option<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  label,
}: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  label: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>(`[data-value="${value}"]`);
    if (!el || !pill.current) return;
    const vars = { x: el.offsetLeft, width: el.offsetWidth, autoAlpha: 1 };
    if (!placed.current) {
      gsap.set(pill.current, vars);
      placed.current = true;
    } else {
      gsap.to(pill.current, { ...vars, duration: 0.38, ease: "settle", overwrite: "auto" });
    }
  });

  return (
    <div
      ref={wrap}
      role="tablist"
      aria-label={label}
      className={cn("relative inline-flex rounded-md border border-line bg-sunken p-[3px]", className)}
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        if (e.key === "ArrowRight") onChange(options[(i + 1) % options.length].value);
        if (e.key === "ArrowLeft") onChange(options[(i - 1 + options.length) % options.length].value);
      }}
    >
      <span ref={pill} aria-hidden className="invisible absolute bottom-[3px] left-0 top-[3px] rounded-[5px] bg-raised shadow-[0_1px_0_rgb(0_0_0/0.12)]" />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            data-value={o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative z-10 flex h-7 items-center gap-2 rounded-[5px] px-3 text-[12.5px] font-medium transition-colors duration-150",
              active ? "text-ink" : "text-ink-2 hover:text-ink",
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={cn("tabular-nums", active ? "text-ink-2" : "text-ink-3")}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

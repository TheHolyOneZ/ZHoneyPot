import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { gsap } from "@/lib/motion";
import { cn } from "@/lib/cn";

export interface ListItem {
  key: string;
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  trailing?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

interface Props {
  items: ListItem[];
  active: number;
  onActive: (i: number) => void;
  onPick: (i: number) => void;
  role: "listbox" | "menu";
  selected?: number;
  idPrefix: string;
  maxHeight?: number;
}

export function OptionList({ items, active, onActive, onPick, role, selected, idPrefix, maxHeight = 280 }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!pill.current) return;
    if (!el) {
      gsap.to(pill.current, { autoAlpha: 0, duration: 0.1 });
      placed.current = false;
      return;
    }
    const vars = { y: el.offsetTop, height: el.offsetHeight, autoAlpha: 1 };
    if (!placed.current) {
      gsap.set(pill.current, vars);
      placed.current = true;
    } else {
      gsap.to(pill.current, { ...vars, duration: 0.18, ease: "settle", overwrite: "auto" });
    }
    const box = list.current!;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 4;
  }, [active, items.length]);

  const danger = items[active]?.danger;

  return (
    <div ref={list} role={role} className="relative overflow-y-auto p-1" style={{ maxHeight }} onMouseLeave={() => onActive(-1)}>
      <span
        ref={pill}
        aria-hidden
        className={cn("invisible absolute left-1 right-1 top-0 rounded-sm", danger ? "bg-sting-wash" : "bg-raised")}
      />
      {items.map((item, i) => {
        const isSelected = selected === i;
        return (
          <div
            key={item.key}
            id={`${idPrefix}-${i}`}
            data-index={i}
            data-float-item
            role={role === "listbox" ? "option" : "menuitem"}
            aria-selected={role === "listbox" ? isSelected : undefined}
            aria-disabled={item.disabled || undefined}
            onMouseEnter={() => !item.disabled && onActive(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => !item.disabled && onPick(i)}
            className={cn(
              "relative z-10 flex cursor-pointer select-none items-center gap-2.5 rounded-sm px-2.5 py-2 text-ui",
              item.danger ? "text-sting-text" : isSelected ? "text-honey-text" : "text-ink",
              item.disabled && "cursor-default opacity-40",
            )}
          >
            {item.icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center text-ink-2">{item.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate", isSelected && "font-semibold")}>{item.label}</span>
              {item.hint && <span className="block truncate text-[11.5px] text-ink-3">{item.hint}</span>}
            </span>
            {item.trailing}
            {role === "listbox" && (
              <svg width="14" height="14" viewBox="0 0 14 14" className={cn("shrink-0", isSelected ? "opacity-100" : "opacity-0")} aria-hidden>
                <path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function useTypeahead(labels: string[], onMatch: (i: number) => void) {
  const buffer = useRef("");
  const timer = useRef<number | undefined>(undefined);
  return (key: string, from: number) => {
    if (key.length !== 1 || !/\S/.test(key)) return false;
    buffer.current += key.toLowerCase();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => (buffer.current = ""), 600);
    const n = labels.length;
    for (let k = 1; k <= n; k++) {
      const i = (from + k) % n;
      if (labels[i].toLowerCase().startsWith(buffer.current)) {
        onMatch(i);
        return true;
      }
    }
    const exact = labels.findIndex((l) => l.toLowerCase().startsWith(buffer.current));
    if (exact >= 0) onMatch(exact);
    return true;
  };
}

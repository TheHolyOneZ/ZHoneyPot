import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

interface Props {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  ariaLabel: string;
  id?: string;
}

export function NumberStepper({ value, onChange, min, max, step = 1, suffix, disabled, ariaLabel, id }: Props) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const commit = (raw: string) => {
    const n = Math.round(Number(raw));
    const next = Number.isFinite(n) && raw.trim() !== "" ? clamp(n) : value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  };
  const bump = (dir: 1 | -1) => commit(String(clamp((Number(draft) || value) + dir * step)));

  const btn = "flex h-full w-8 items-center justify-center text-ink-2 transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-30";

  return (
    <div className={cn("inline-flex h-9 items-stretch overflow-hidden rounded-sm border border-line bg-sunken focus-within:border-honey focus-within:shadow-[0_0_0_3px_var(--honey-wash)]", disabled && "opacity-50")}>
      <button type="button" tabIndex={-1} aria-label="Decrease" className={btn} disabled={disabled || value <= min} onClick={() => bump(-1)}>
        <Minus className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <input
        id={id}
        role="spinbutton"
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        inputMode="numeric"
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(draft);
          if (e.key === "ArrowUp") (e.preventDefault(), bump(1));
          if (e.key === "ArrowDown") (e.preventDefault(), bump(-1));
        }}
        className="w-14 border-x border-line bg-transparent text-center text-ui tabular-nums text-ink outline-none"
      />
      <button type="button" tabIndex={-1} aria-label="Increase" className={btn} disabled={disabled || value >= max} onClick={() => bump(1)}>
        <Plus className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      {suffix && <span className="flex items-center border-l border-line px-2.5 text-[12.5px] text-ink-3">{suffix}</span>}
    </div>
  );
}

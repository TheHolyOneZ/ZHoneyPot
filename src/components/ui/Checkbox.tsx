import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { gsap } from "@/lib/motion";
import { cn } from "@/lib/cn";

interface Props {
  checked: boolean | "mixed";
  onChange: (v: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function Checkbox({ checked, onChange, label, description, ariaLabel, disabled, className }: Props) {
  const id = useId();
  const tick = useRef<SVGPathElement>(null);
  const bar = useRef<SVGPathElement>(null);
  const box = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  const on = checked === true;
  const mixed = checked === "mixed";

  useLayoutEffect(() => {
    if (!tick.current || !bar.current) return;
    const t = tick.current;
    const b = bar.current;
    if (first.current) {
      gsap.set(t, { drawSVG: on ? "0% 100%" : "0% 0%", autoAlpha: on ? 1 : 0 });
      gsap.set(b, { drawSVG: mixed ? "0% 100%" : "50% 50%", autoAlpha: mixed ? 1 : 0 });
      first.current = false;
      return;
    }
    if (on) {
      gsap.set(t, { autoAlpha: 1 });
      gsap.fromTo(t, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.24, ease: "power2.out", overwrite: true });
    } else {
      gsap.to(t, { drawSVG: "0% 0%", duration: 0.12, ease: "power2.in", overwrite: true, onComplete: () => gsap.set(t, { autoAlpha: 0 }) });
    }
    if (mixed) {
      gsap.set(b, { autoAlpha: 1 });
      gsap.fromTo(b, { drawSVG: "50% 50%" }, { drawSVG: "0% 100%", duration: 0.18, overwrite: true });
    } else {
      gsap.to(b, { drawSVG: "50% 50%", duration: 0.12, overwrite: true, onComplete: () => gsap.set(b, { autoAlpha: 0 }) });
    }
    if (on || mixed) gsap.fromTo(box.current, { scale: 0.86 }, { scale: 1, duration: 0.4, ease: "elastic.out(1.2, 0.5)" });
  }, [on, mixed]);

  const control = (
    <button
      ref={box}
      id={id}
      type="button"
      role="checkbox"
      aria-checked={mixed ? "mixed" : on}
      aria-label={label ? undefined : ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
      className={cn(
        "relative inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-150",
        on || mixed ? "border-honey bg-honey text-honey-ink" : "border-line-strong bg-sunken hover:border-ink-3",
        disabled && "opacity-45",
      )}
    >
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
        <path ref={tick} d="M2.2 6.4l2.4 2.4L9.8 3.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path ref={bar} d="M2.5 6h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );

  if (!label) return <span className={className}>{control}</span>;

  return (
    <div className={cn("flex items-start gap-3", disabled && "opacity-60", className)}>
      <span className="pt-[2px]">{control}</span>
      <label htmlFor={id} className="min-w-0 cursor-pointer select-none">
        <span className="block text-ui text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{description}</span>}
      </label>
    </div>
  );
}

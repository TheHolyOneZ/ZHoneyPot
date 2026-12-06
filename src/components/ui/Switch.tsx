import { useId } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, description, disabled }: Props) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-6 py-3", disabled && "opacity-50")}>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-ui font-medium text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border transition-colors duration-200",
          checked ? "border-honey bg-honey" : "border-line-strong bg-sunken",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.9,.1,1.15)]",
            checked ? "translate-x-[18px] bg-honey-ink" : "translate-x-[2px] bg-ink-3",
          )}
        />
      </button>
    </div>
  );
}

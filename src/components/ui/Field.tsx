import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, error, optional, className, children }: Props) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="flex items-baseline gap-2 text-ui font-medium text-ink">
        {label}
        {optional && <span className="text-[12px] font-normal text-ink-3">optional</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[12.5px] leading-snug text-sting-text">{error}</p>
      ) : hint ? (
        <p className="text-[12.5px] leading-snug text-ink-2">{hint}</p>
      ) : null}
    </div>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Severity, TokenStatus } from "@/lib/types";

type Tone = "neutral" | "honey" | "sting" | "circuit" | "steel";

const TONE: Record<Tone, string> = {
  neutral: "bg-raised text-ink-2",
  honey: "bg-honey-wash text-honey-text",
  sting: "bg-sting-wash text-sting-text",
  circuit: "bg-circuit-wash text-circuit-text",
  steel: "bg-steel-wash text-steel",
};

export function Tag({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-[11.5px] font-semibold", TONE[tone], className)}>
      {children}
    </span>
  );
}

const SEVERITY_TONE: Record<Severity, Tone> = { info: "steel", warn: "honey", critical: "sting" };
const SEVERITY_LABEL: Record<Severity, string> = { info: "Info", warn: "Warn", critical: "Critical" };

export function SeverityTag({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <Tag tone={SEVERITY_TONE[severity]} className={className}>
      {SEVERITY_LABEL[severity]}
    </Tag>
  );
}

const STATUS: Record<TokenStatus, { tone: Tone; label: string }> = {
  active: { tone: "circuit", label: "Armed" },
  missing: { tone: "sting", label: "Missing" },
  disabled: { tone: "neutral", label: "Disabled" },
};

export function StatusTag({ status }: { status: TokenStatus }) {
  const s = STATUS[status];
  return <Tag tone={s.tone}>{s.label}</Tag>;
}

export function SeverityDot({ severity, className }: { severity: Severity; className?: string }) {
  const color = severity === "critical" ? "bg-sting" : severity === "warn" ? "bg-honey" : "bg-steel";
  return <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", color, className)} aria-hidden />;
}

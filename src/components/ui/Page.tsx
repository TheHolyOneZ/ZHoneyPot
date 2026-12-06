import type { ReactNode } from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  lede,
  actions,
  className,
}: {
  title: ReactNode;
  lede?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-8 flex items-end justify-between gap-6", className)}>
      <div className="min-w-0">
        <h1 className="heading text-[46px] font-[800]">{title}</h1>
        {lede && <p className="mt-2 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-2">{lede}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 pb-1">{actions}</div>}
    </header>
  );
}

export function Section({
  title,
  aside,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      {(title || aside) && (
        <div className="mb-3 flex items-baseline justify-between gap-4">
          {title && <h2 className="heading text-[22px]">{title}</h2>}
          {aside && <div className="text-ui text-ink-2">{aside}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-md border border-line bg-surface", className)}>{children}</div>;
}

const CALLOUT = {
  info: { icon: Info, cls: "bg-steel-wash text-ink", iconCls: "text-steel" },
  warn: { icon: TriangleAlert, cls: "bg-honey-wash text-ink", iconCls: "text-honey-text" },
  danger: { icon: CircleAlert, cls: "bg-sting-wash text-ink", iconCls: "text-sting-text" },
};

export function Callout({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof CALLOUT;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const c = CALLOUT[tone];
  const Icon = c.icon;
  return (
    <div className={cn("flex gap-3 rounded-md px-4 py-3", c.cls, className)} role={tone === "danger" ? "alert" : undefined}>
      <Icon className={cn("mt-[2px] h-4 w-4 shrink-0", c.iconCls)} strokeWidth={2} />
      <div className="min-w-0 flex-1 text-ui leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && "mt-0.5", "text-ink-2")}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  art,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  art?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-3 rounded-md border border-dashed border-line-strong px-7 py-9", className)}>
      {art}
      <h3 className="heading text-[24px]">{title}</h3>
      {children && <div className="max-w-[56ch] text-ui leading-relaxed text-ink-2">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function KV({
  label,
  children,
  mono,
  className,
}: {
  label: ReactNode;
  children: ReactNode;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-[112px_minmax(0,1fr)] gap-4 py-2", className)}>
      <dt className="text-ui text-ink-3">{label}</dt>
      <dd className={cn("min-w-0 text-ui text-ink", mono && "font-mono break-all text-[12px] leading-relaxed")}>{children}</dd>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-sm bg-raised", className)} />;
}

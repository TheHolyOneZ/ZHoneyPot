import { useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Braces, Check, ChevronDown, Copy, FileDown, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Callout, EmptyState, KV, Panel, Section, Skeleton } from "@/components/ui/Page";
import { SeverityTag, Tag } from "@/components/ui/Tag";
import { keys } from "@/hooks/queries";
import { AlertsAPI } from "@/ipc/alerts";
import { TokensAPI } from "@/ipc/tokens";
import { ago, alertParts, EVENT_LABEL, judgeProcess, stamp, targetLabel, tildify } from "@/lib/format";
import { compactV6, portName, scopeOf } from "@/lib/net";
import { alertMarkdown, exportAlert } from "@/lib/report";
import { Menu } from "@/components/ui/Menu";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";
import type { Alert, ProcessInfo, Token } from "@/lib/types";

export function AlertDetail() {
  const { id } = useParams({ from: "/alerts/$id" });
  const qc = useQueryClient();
  const { data: alert, isLoading, error } = useQuery({ queryKey: keys.alert(id), queryFn: () => AlertsAPI.get(id) });
  const { data: token } = useQuery({
    queryKey: ["token", alert?.token_id],
    queryFn: () => TokensAPI.get(alert!.token_id),
    enabled: !!alert?.token_id,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-12 w-[32rem]" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!alert) {
    return (
      <EmptyState
        title="This alert doesn't exist"
        action={
          <Link to="/alerts">
            <Button variant="secondary">Back to alerts</Button>
          </Link>
        }
      >
        {error ? error.message : "It may have been removed together with its token."}
      </EmptyState>
    );
  }

  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.alert(id) });
    qc.invalidateQueries({ queryKey: keys.alertsAll });
    qc.invalidateQueries({ queryKey: keys.counts });
  };

  return <Detail alert={alert} token={token ?? null} onChanged={refresh} />;
}

function Detail({ alert, token, onChanged }: { alert: Alert; token: Token | null; onChanged: () => void }) {
  const p = alert.process_info;
  const verdict = judgeProcess(p);
  const name = targetLabel(alert, token);
  const { actor, rest } = alertParts(alert, name);
  const [exporting, setExporting] = useState<"md" | "json" | null>(null);

  const doExport = async (format: "md" | "json") => {
    setExporting(format);
    try {
      const path = await exportAlert(alert, token, format);
      if (path) toast.success("Alert exported", { description: tildify(path) });
    } catch (e) {
      toast.error("Export failed", { description: String(e) });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-9">
      <div>
        <Link to="/alerts" className="inline-flex items-center gap-1.5 text-ui text-ink-2 hover:text-ink">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} /> All alerts
        </Link>
        <div className="mt-4 flex items-end justify-between gap-8">
          <div className="min-w-0">
            <h1 className="heading text-[44px] font-[800]">
              {actor && <span className="font-mono text-[0.62em] font-semibold tracking-tight">{actor} </span>}
              {rest}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-ui text-ink-2">
              {alert.is_test ? <Tag>Test</Tag> : <SeverityTag severity={alert.severity} />}
              <Tag>{EVENT_LABEL[alert.event_kind]}</Tag>
              <span className="ml-1">{stamp(alert.triggered_at)}</span>
              <span className="text-ink-3">({ago(alert.triggered_at)})</span>
            </div>
            {token && <p className="mt-1.5 font-mono text-[12px] text-ink-3">{tildify(token.path)}</p>}
          </div>
          <div className="flex shrink-0 gap-2 pb-1">
            <Menu
              items={[
                { key: "md", label: "Markdown report", hint: "Readable summary for notes or a ticket", icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => doExport("md") },
                { key: "json", label: "JSON", hint: "Everything captured, machine readable", icon: <Braces className="h-3.5 w-3.5" />, onSelect: () => doExport("json") },
                {
                  key: "copy",
                  label: "Copy as Markdown",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onSelect: () =>
                    navigator.clipboard.writeText(alertMarkdown(alert, token)).then(
                      () => toast.success("Report copied"),
                      () => toast.error("Couldn't reach the clipboard"),
                    ),
                },
              ]}
              trigger={(p) => (
                <Button {...p} variant="secondary" busy={exporting !== null} icon={<FileDown className="h-4 w-4" strokeWidth={1.75} />}>
                  Export
                  <ChevronDown className="h-3.5 w-3.5 text-ink-3" strokeWidth={2} />
                </Button>
              )}
            />
          </div>
        </div>
      </div>

      <Verdict alert={alert} verdict={verdict} />

      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)] gap-10">
        <Section title="Process">
          {p ? <ProcessFacts p={p} /> : (
            <p className="rounded-md border border-dashed border-line-strong px-5 py-5 text-ui text-ink-2">
              Not captured. The process opened the file and exited before ZHoneyPot could read <code>/proc</code>. Short-lived scripts
              often do this. A kill-process auto-response rule can stop the next one in its tracks.
            </p>
          )}
        </Section>
        <div className="space-y-10">
          {p && (p.parent_chain.length > 0 || p.pid != null) && (
            <Section title="Lineage">
              <Lineage p={p} suspicious={!verdict?.benign && !alert.is_test} />
            </Section>
          )}
          <Review alert={alert} onChanged={onChanged} />
        </div>
      </div>

      <Network alert={alert} />

      {alert.raw_event != null && (
        <details className="group">
          <summary className="heading cursor-pointer list-none text-[22px] marker:hidden">
            <span className="inline-block transition-transform group-open:rotate-90">›</span> Raw event
          </summary>
          <pre className="mt-3 overflow-x-auto rounded-md bg-sunken p-4 font-mono text-[11.5px] leading-relaxed text-ink-2">
            {JSON.stringify(alert.raw_event, null, 2)}
          </pre>
        </details>
      )}

      <dl className="grid grid-cols-2 gap-x-10 border-t border-line pt-4">
        <KV label="Alert ID" mono>{alert.id}</KV>
        <KV label="Token ID" mono>{alert.token_id}</KV>
      </dl>
    </div>
  );
}

function Verdict({ alert, verdict }: { alert: Alert; verdict: ReturnType<typeof judgeProcess> }) {
  if (alert.is_test) {
    return (
      <Callout tone="info" title="This was a test.">
        Someone pressed Test on the Tokens page. Nothing actually opened the file.
      </Callout>
    );
  }
  if (!verdict) {
    return (
      <Callout tone="warn" title="The process got away before it could be identified.">
        Treat it as suspicious until you can explain it. Check what was running at {stamp(alert.triggered_at)}, and look at the network
        snapshot below for unexpected outbound connections.
      </Callout>
    );
  }
  if (verdict.benign) {
    return (
      <Callout tone="info" title={`This looks like ${verdict.benign}.`}>
        Indexers and file managers read new files to build search results and thumbnails. If the lineage below starts at your desktop
        session and nothing else looks odd, mark it reviewed. To stop it, exclude the token's folder from indexing.
      </Callout>
    );
  }
  return (
    <Callout tone="danger" title={`${verdict.name} is not a program that should open this file.`}>
      Check the command line and lineage below. A shell, script interpreter or unfamiliar binary reading credentials is how theft
      usually looks. If you don't recognise it, assume the machine is compromised.
    </Callout>
  );
}

function CopyValue({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="group flex items-start gap-2">
      <span className="min-w-0 flex-1 break-all">{value}</span>
      <button
        type="button"
        aria-label="Copy"
        className="mt-px shrink-0 text-ink-3 opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
        onClick={() =>
          navigator.clipboard.writeText(value).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          })
        }
      >
        {done ? <Check className="h-3.5 w-3.5 text-circuit-text" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

function ProcessFacts({ p }: { p: ProcessInfo }) {
  return (
    <Panel className="px-4 py-1.5">
      <dl className="divide-y divide-line">
        {p.exe && <KV label="Program" mono><span data-copy={p.exe} data-copy-label="path"><CopyValue value={p.exe} /></span></KV>}
        {p.cmdline && <KV label="Command" mono><CopyValue value={p.cmdline} /></KV>}
        <KV label="PID">
          <span className="tabular-nums">{p.pid ?? "?"}</span>
          {p.ppid != null && <span className="ml-3 text-ink-3">parent {p.ppid}</span>}
        </KV>
        {(p.username || p.uid != null) && (
          <KV label="User">
            {p.username ?? "?"}
            {p.uid != null && <span className="ml-2 text-ink-3">uid {p.uid}</span>}
          </KV>
        )}
        {p.cwd && <KV label="Working dir" mono><CopyValue value={p.cwd} /></KV>}
        {p.exe_sha256 && <KV label="SHA-256" mono><span data-copy={p.exe_sha256} data-copy-label="hash"><CopyValue value={p.exe_sha256} /></span></KV>}
      </dl>
    </Panel>
  );
}

function Lineage({ p, suspicious }: { p: ProcessInfo; suspicious: boolean }) {
  const scope = useRef<HTMLOListElement>(null);
  const parents = [...p.parent_chain].reverse().map((s) => {
    const m = s.match(/^(.*)\((\d+)\)$/);
    return m ? { name: m[1], pid: m[2] } : { name: s, pid: "" };
  });
  const self = { name: p.exe?.split("/").pop() ?? p.cmdline?.split(/\s+/)[0]?.split("/").pop() ?? "process", pid: String(p.pid ?? "") };
  const nodes = [...parents, self];

  useGSAP(
    () => {
      const line = scope.current?.querySelector("path");
      const dots = scope.current?.querySelectorAll("[data-dot]");
      const labels = scope.current?.querySelectorAll("[data-label]");
      if (!line || !dots || !labels) return;
      gsap
        .timeline({ delay: 0.15 })
        .fromTo(line, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.12 * nodes.length + 0.3, ease: "power1.inOut" })
        .from(dots, { scale: 0, transformOrigin: "50% 50%", duration: 0.35, ease: "back.out(3)", stagger: 0.12 }, 0)
        .from(labels, { autoAlpha: 0, x: -6, duration: 0.3, stagger: 0.12 }, 0.05);
    },
    { scope, dependencies: [nodes.length] },
  );

  const ROW = 34;
  return (
    <ol ref={scope} className="relative" style={{ height: nodes.length * ROW }}>
      <svg className="absolute left-0 top-0" width={14} height={nodes.length * ROW} aria-hidden>
        <path d={`M7 ${ROW / 2} V ${(nodes.length - 1) * ROW + ROW / 2}`} stroke="var(--line-strong)" strokeWidth={1.5} fill="none" />
      </svg>
      {nodes.map((n, i) => {
        const last = i === nodes.length - 1;
        return (
          <li key={`${n.pid}-${i}`} className="absolute left-0 right-0 flex items-center gap-3" style={{ top: i * ROW, height: ROW }}>
            <span
              data-dot
              className={cn(
                "relative z-10 ml-[3px] h-2 w-2 shrink-0 rounded-full",
                last ? (suspicious ? "bg-sting ring-4 ring-sting-wash" : "bg-steel ring-4 ring-steel-wash") : "bg-ink-3",
              )}
            />
            <span data-label className="flex min-w-0 items-baseline gap-2">
              <span className={cn("truncate font-mono text-[12px]", last ? "font-semibold text-ink" : "text-ink-2")}>{n.name}</span>
              {n.pid && <span className="text-[11.5px] tabular-nums text-ink-3">{n.pid}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Review({ alert, onChanged }: { alert: Alert; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const ack = useMutation({
    mutationFn: () => AlertsAPI.acknowledge(alert.id, note.trim() || undefined),
    onSuccess: () => {
      onChanged();
      toast.success("Marked reviewed");
    },
    onError: (e: Error) => toast.error("Couldn't save the review", { description: e.message }),
  });

  if (alert.acknowledged) {
    return (
      <Section title="Review">
        <p className="text-ui text-ink-2">
          Reviewed {alert.ack_at ? ago(alert.ack_at) : ""}.
        </p>
        {alert.note && <p className="mt-2 whitespace-pre-wrap rounded-md bg-raised px-3 py-2 text-ui text-ink">{alert.note}</p>}
      </Section>
    );
  }

  if (alert.is_test) return null;

  return (
    <Section title="Review">
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        placeholder="What was it? A note helps when you look back later."
        className="field resize-none"
      />
      <Button className="mt-2" variant="primary" busy={ack.isPending} onClick={() => ack.mutate()} icon={<Check className="h-4 w-4" strokeWidth={2.25} />}>
        Mark reviewed
      </Button>
    </Section>
  );
}

function Network({ alert }: { alert: Alert }) {
  const conns = alert.network_info.filter(
    (c) => c.state === "ESTABLISHED" && !(scopeOf(c.local_addr) === "loopback" && scopeOf(c.remote_addr) === "loopback"),
  );
  const external = conns.filter((c) => scopeOf(c.remote_addr) === "public");
  if (alert.network_info.length === 0) return null;

  return (
    <Section
      title="Network at that moment"
      aside={external.length > 0 ? <span className="font-medium text-honey-text">{external.length} to the internet</span> : undefined}
    >
      <p className="mb-3 max-w-[72ch] text-[12.5px] text-ink-2">
        Every established connection on the machine when the alert fired, not only the offending process. Look for connections that
        appeared around the time of the alert.
      </p>
      {conns.length === 0 ? (
        <p className="text-ui text-ink-3">No established connections outside loopback.</p>
      ) : (
        <table className="hairline-table w-full text-ui">
          <thead>
            <tr className="border-b border-line">
              <th className="w-20 py-2">Proto</th>
              <th className="py-2">Local</th>
              <th className="py-2">Remote</th>
              <th className="w-28 py-2">Scope</th>
            </tr>
          </thead>
          <tbody>
            {conns.map((c, i) => {
              const scope = scopeOf(c.remote_addr);
              const pub = scope === "public";
              const pn = portName(c.remote_addr);
              return (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className="py-2 font-mono text-[11.5px] text-ink-3">{c.protocol}</td>
                  <td className="py-2 font-mono text-[11.5px] text-ink-2">{compactV6(c.local_addr)}</td>
                  <td className={cn("py-2 font-mono text-[11.5px]", pub ? "font-semibold text-honey-text" : "text-ink-2")}>
                    {compactV6(c.remote_addr)}
                    {pn && <span className="ml-2 font-sans text-[11.5px] font-normal text-ink-3">{pn}</span>}
                  </td>
                  <td className="py-2 text-[12px] text-ink-3">{pub ? "internet" : scope === "private" ? "local network" : scope}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Section>
  );
}

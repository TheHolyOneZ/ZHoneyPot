import { Fragment, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, isToday, isYesterday } from "date-fns";
import { Check, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { ScrambleText } from "@/components/ScrambleText";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Callout, EmptyState, PageHeader, Skeleton } from "@/components/ui/Page";
import { Segmented } from "@/components/ui/Segmented";
import { SeverityTag, Tag } from "@/components/ui/Tag";
import { Tooltip } from "@/components/ui/Tooltip";
import { keys, useAlertCounts, useAlerts, useChain, useTokenMap } from "@/hooks/queries";
import { exitRow, useFlipList } from "@/hooks/useFlipList";
import { AlertsAPI } from "@/ipc/alerts";
import { ago, alertParts, clock, judgeProcess, plural, targetLabel, tildify } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Alert } from "@/lib/types";

type View = "open" | "all" | "tests";

function dayLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEEE d MMMM");
}

export function AlertInbox() {
  const search = useSearch({ from: "/alerts" });
  const navigate = useNavigate();
  const view: View = search.view ?? "open";
  const [limit, setLimit] = useState(200);
  const { data: alerts = [], isLoading } = useAlerts(limit);
  const { data: counts } = useAlertCounts();
  const { map: tokens } = useTokenMap();
  const qc = useQueryClient();
  const list = useRef<HTMLDivElement>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const visible = useMemo(() => {
    if (view === "open") return alerts.filter((a) => !a.acknowledged && !a.is_test);
    if (view === "tests") return alerts.filter((a) => a.is_test);
    return alerts;
  }, [alerts, view]);

  const testCount = alerts.filter((a) => a.is_test).length;
  useFlipList(list, `${view}|${visible.map((a) => a.id).join(",")}`);

  const ack = useMutation({
    mutationFn: (id: string) => AlertsAPI.acknowledge(id),
    onSuccess: async (_, id) => {
      if (view === "open") await exitRow(list.current?.querySelector(`[data-flip-id="${id}"]`));
      qc.setQueriesData<Alert[]>({ queryKey: keys.alertsAll }, (old) =>
        old?.map((a) => (a.id === id ? { ...a, acknowledged: true, ack_at: new Date().toISOString() } : a)),
      );
      qc.invalidateQueries({ queryKey: keys.counts });
    },
    onError: (e: Error) => toast.error("Couldn't mark the alert reviewed", { description: e.message }),
  });

  const ackAll = useMutation({
    mutationFn: AlertsAPI.acknowledgeAll,
    onSuccess: (n) => {
      setConfirmAll(false);
      qc.invalidateQueries({ queryKey: keys.alertsAll });
      qc.invalidateQueries({ queryKey: keys.counts });
      toast.success(`Marked ${plural(n, "alert")} reviewed`);
    },
    onError: (e: Error) => toast.error("Couldn't update alerts", { description: e.message }),
  });

  const unreviewed = counts?.unreviewed ?? 0;
  const setView = (v: View) => navigate({ to: "/alerts", search: v === "open" ? {} : { view: v }, replace: true });

  return (
    <div>
      <PageHeader
        title="Alerts"
        lede={
          unreviewed > 0
            ? `${plural(unreviewed, "alert")} waiting for you. Open one to see which process touched the file, its parent chain and the network state at that moment.`
            : "Everything that touched a token, newest first. Each alert is sealed into a tamper-evident chain."
        }
        actions={
          unreviewed > 0 && (
            <Button variant="secondary" icon={<CheckCheck className="h-4 w-4" strokeWidth={2} />} onClick={() => setConfirmAll(true)}>
              Mark all reviewed
            </Button>
          )
        }
      />

      <ChainStrip />

      <div className="mb-4 mt-6 flex items-center justify-between">
        <Segmented
          label="Filter alerts"
          value={view}
          onChange={setView}
          options={[
            { value: "open", label: "Needs review", count: unreviewed },
            { value: "all", label: "All", count: counts?.total },
            { value: "tests", label: "Tests", count: testCount },
          ]}
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[60px] w-full" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={view === "open" ? "Nothing to review" : view === "tests" ? "No test alerts" : "No alerts yet"}
          action={
            view === "open" && alerts.length > 0 ? (
              <Button variant="ghost" onClick={() => setView("all")}>
                Show all alerts
              </Button>
            ) : view !== "open" || alerts.length === 0 ? (
              <Link to="/tokens">
                <Button variant="secondary">Send a test alert</Button>
              </Link>
            ) : null
          }
        >
          {view === "open"
            ? "Every real alert has been looked at. New ones will appear here the moment something touches a token."
            : "Use the Test button on a token to see how an alert flows through ZHoneyPot."}
        </EmptyState>
      ) : (
        <div ref={list} className="relative">
          {visible.map((a, i) => {
            const day = dayLabel(a.triggered_at);
            const showDay = i === 0 || dayLabel(visible[i - 1].triggered_at) !== day;
            return (
              <Fragment key={a.id}>
                {showDay && (
                  <h3 data-flip-id={`day-${day}`} className="pb-1.5 pt-5 text-[12.5px] font-semibold text-ink-3 first:pt-0">
                    {day}
                  </h3>
                )}
                <AlertRow alert={a} tokenLabel={tokens.get(a.token_id)} onAck={() => ack.mutate(a.id)} acking={ack.isPending && ack.variables === a.id} />
              </Fragment>
            );
          })}
          {alerts.length >= limit && view === "all" && (
            <div className="pt-6">
              <Button variant="ghost" onClick={() => setLimit((l) => l + 200)}>
                Load older alerts
              </Button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        onConfirm={() => ackAll.mutate()}
        busy={ackAll.isPending}
        title={`Mark ${plural(unreviewed, "alert")} reviewed?`}
        confirmLabel="Mark all reviewed"
      >
        Use this after you've confirmed they were your own tools or a file indexer. Alerts are never deleted; they stay in the
        chain and under All.
      </ConfirmDialog>
    </div>
  );
}

function AlertRow({
  alert: a,
  tokenLabel,
  onAck,
  acking,
}: {
  alert: Alert;
  tokenLabel?: import("@/lib/types").Token;
  onAck: () => void;
  acking: boolean;
}) {
  const verdict = judgeProcess(a.process_info);
  const open = !a.acknowledged && !a.is_test;
  const name = targetLabel(a, tokenLabel);
  const { actor, rest } = alertParts(a, name);

  return (
    <div
      data-flip-id={a.id}
      className={cn(
        "group grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-3 pl-2 pr-1",
        !open && "text-ink-2",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", open ? "bg-sting" : "bg-transparent")} />
      <Link to="/alerts/$id" params={{ id: a.id }} className="min-w-0">
        <p className="flex min-w-0 items-center gap-2 text-ui">
          <span className={cn("truncate", open && "text-ink")}>
            {actor && <span className={cn("font-mono text-[11.5px]", open ? "font-semibold" : "text-ink-2")}>{actor} </span>}
            {rest}
          </span>
          {a.is_test && <Tag>Test</Tag>}
          {verdict?.benign && <Tag tone="steel">Probably {verdict.benign}</Tag>}
        </p>
        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-3">
          {tokenLabel ? tildify(tokenLabel.path) : a.token_id}
          {a.process_info?.pid != null && <span className="ml-3">pid {a.process_info.pid}</span>}
          {a.process_info?.cmdline && <span className="ml-3">{a.process_info.cmdline}</span>}
        </p>
      </Link>
      <div className="flex items-center gap-3">
        <span className="flex w-[86px] justify-end">
          <Tooltip label={clock(a.triggered_at)}>
            <span className="text-[12.5px] tabular-nums text-ink-3">{ago(a.triggered_at)}</span>
          </Tooltip>
        </span>
        <span className="w-[62px]">{!a.is_test && <SeverityTag severity={a.severity} />}</span>
        <span className="flex w-[132px] justify-end">
          {open ? (
            <Button size="sm" variant="ghost" busy={acking} onClick={onAck} icon={<Check className="h-3.5 w-3.5" strokeWidth={2.25} />}>
              Mark reviewed
            </Button>
          ) : a.acknowledged ? (
            <span className="pr-2.5 text-[12px] text-ink-3">reviewed</span>
          ) : null}
        </span>
      </div>
    </div>
  );
}

function ChainStrip() {
  const { data: chain, refetch, dataUpdatedAt } = useChain();
  const qc = useQueryClient();
  const [checking, setChecking] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const rebuild = useMutation({
    mutationFn: AlertsAPI.rebuildChain,
    onSuccess: (n) => {
      setConfirm(false);
      qc.invalidateQueries({ queryKey: keys.chain });
      toast.success(`Chain re-sealed over ${plural(n, "alert")}`);
    },
    onError: (e: Error) => toast.error("Couldn't re-seal the chain", { description: e.message }),
  });

  const verify = async () => {
    setChecking(true);
    const t = performance.now();
    await refetch();
    setTimeout(() => setChecking(false), Math.max(0, 650 - (performance.now() - t)));
  };

  if (chain && !chain.ok && !checking) {
    return (
      <>
        <Callout
          tone="danger"
          title={`The alert chain breaks at link ${chain.tampered_at_seq}.`}
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={verify}>
                Check again
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setConfirm(true)}>
                Re-seal
              </Button>
            </div>
          }
        >
          An alert stored in the database no longer matches the hash it was sealed with. Someone may have edited or deleted alerts to
          hide their tracks. Export what you need before re-sealing.
        </Callout>
        <ConfirmDialog
          open={confirm}
          onClose={() => setConfirm(false)}
          onConfirm={() => rebuild.mutate()}
          busy={rebuild.isPending}
          tone="danger"
          title="Re-seal the alert chain?"
          confirmLabel="Re-seal chain"
        >
          This hashes every alert again as it is now and throws away the evidence of the break. Only do this if you know why the chain
          broke, for example after restoring a backup.
        </ConfirmDialog>
      </>
    );
  }

  const text = checking || !chain ? "verifying every link" : `intact across ${plural(chain.length, "link")}`;

  return (
    <div className="flex items-center gap-3 border-y border-line py-2.5 text-ui text-ink-2">
      <span className={cn("h-1.5 w-1.5 rounded-full", checking || !chain ? "bg-ink-3" : "bg-circuit")} />
      <span>
        Alert chain <ScrambleText text={text} className="font-mono text-[11.5px] text-ink" />
      </span>
      {chain && !checking && <span className="text-[12px] text-ink-3">checked {ago(new Date(dataUpdatedAt).toISOString())}</span>}
      <button onClick={verify} disabled={checking} className="ml-auto text-[12.5px] font-medium text-honey-text hover:underline disabled:opacity-50">
        Verify now
      </button>
    </div>
  );
}

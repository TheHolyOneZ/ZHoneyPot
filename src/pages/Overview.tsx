import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { Tripwire } from "@/components/Tripwire";
import { ScrambleText } from "@/components/ScrambleText";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Callout, KV, Panel, Section, Skeleton } from "@/components/ui/Page";
import { SeverityTag } from "@/components/ui/Tag";
import { keys, useAlerts, useChain, useDaemonStatus, useTokenMap } from "@/hooks/queries";
import { AutonomousAPI } from "@/ipc/autonomous";
import { TemplatesAPI } from "@/ipc/daemon";
import { ago, alertParts, alertSentence, clock, plural, targetLabel, uptime } from "@/lib/format";
import { gsap, SplitText, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";
import type { Alert, TemplateDeployResult, Token } from "@/lib/types";

let introPlayed = false;

type Mood = "loading" | "empty" | "alert" | "missing" | "quiet";

export function Overview() {
  const { data: tokens, map: tokenMap, isSuccess: tokensReady } = useTokenMap();
  const { data: alerts = [] } = useAlerts(200);
  const { data: settings } = useQuery({ queryKey: ["autonomous-settings"], queryFn: AutonomousAPI.getSettings });
  const intro = useRef(!introPlayed);
  useEffect(() => {
    introPlayed = true;
  }, []);

  const list = tokens ?? [];
  const unreviewed = useMemo(() => alerts.filter((a) => !a.acknowledged && !a.is_test), [alerts]);
  const hot = useMemo(() => new Set(unreviewed.map((a) => a.token_id)), [unreviewed]);
  const missing = list.filter((t) => t.status === "missing");
  const lastReal = alerts.find((a) => !a.is_test);

  const mood: Mood = !tokensReady
    ? "loading"
    : list.length === 0
      ? "empty"
      : unreviewed.length > 0
        ? "alert"
        : missing.length > 0
          ? "missing"
          : "quiet";

  return (
    <div className="space-y-10">
      <Hero
        mood={mood}
        count={mood === "alert" ? unreviewed.length : mood === "missing" ? missing.length : list.length}
        latest={unreviewed[0]}
        latestToken={unreviewed[0] ? tokenMap.get(unreviewed[0].token_id) : undefined}
        lastReal={lastReal}
        selfHeal={settings?.self_heal_enabled ?? false}
        intro={intro.current}
      />

      <div className="-mt-4">
        {tokensReady ? <Tripwire tokens={list} hot={hot} intro={intro.current} /> : <div className="h-[118px]" />}
      </div>

      <InotifyWarning />

      {mood === "empty" ? (
        <Templates />
      ) : (
        <div className="grid grid-cols-[minmax(0,1.75fr)_minmax(280px,1fr)] gap-10">
          <Activity alerts={alerts.slice(0, 9)} tokens={tokenMap} />
          <Health tokens={list} selfHeal={settings?.self_heal_enabled ?? false} healDelay={settings?.heal_delay_secs ?? 60} />
        </div>
      )}
    </div>
  );
}

function Hero({
  mood,
  count,
  latest,
  latestToken,
  lastReal,
  selfHeal,
  intro,
}: {
  mood: Mood;
  count: number;
  latest?: Alert;
  latestToken?: Token;
  lastReal?: Alert;
  selfHeal: boolean;
  intro: boolean;
}) {
  const scope = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  let headline = "";
  let sub = "";
  let action: React.ReactNode = null;

  switch (mood) {
    case "loading":
      break;
    case "empty":
      headline = "Nothing on the wire yet.";
      sub = "Deploy a template to place a handful of convincing decoys in one go, or build a single token by hand.";
      break;
    case "alert":
      headline = count === 1 ? "One alert needs a look." : `${count} alerts need a look.`;
      if (latest) {
        sub = `Latest: ${alertSentence(latest, targetLabel(latest, latestToken))}, ${ago(latest.triggered_at)}.`;
      }
      action = (
        <Button variant="primary" size="lg" onClick={() => navigate({ to: "/alerts" })}>
          Review alerts
        </Button>
      );
      break;
    case "missing":
      headline = count === 1 ? "One token is missing." : `${count} tokens are missing.`;
      sub = selfHeal
        ? "Something deleted or moved the file. Self-healing will put it back shortly."
        : "Something deleted or moved the file. Turn on self-healing to restore missing tokens automatically.";
      action = (
        <Button variant="secondary" size="lg" onClick={() => navigate({ to: "/tokens" })}>
          View tokens
        </Button>
      );
      break;
    case "quiet":
      headline = "Quiet.";
      sub = `${count === 1 ? "Your token is" : `All ${count} tokens are`} armed. ${lastReal ? `The last real alert was ${ago(lastReal.triggered_at)}.` : "Nothing has touched them so far."}`;
      action = (
        <Button variant="secondary" size="lg" icon={<Plus className="h-4 w-4" strokeWidth={2} />} onClick={() => navigate({ to: "/create" })}>
          New token
        </Button>
      );
      break;
  }

  useGSAP(
    () => {
      const h = scope.current?.querySelector("h1");
      const p = scope.current?.querySelector("p");
      if (!h || !p || mood === "loading") return;
      if (intro) {
        const split = SplitText.create(h, { type: "words", mask: "words" });
        gsap
          .timeline({ onComplete: () => split.revert() })
          .from(split.words, { yPercent: 105, duration: 0.8, ease: "settle", stagger: 0.06 })
          .from(p, { autoAlpha: 0, y: 6, duration: 0.5 }, "-=0.45");
      } else {
        gsap.from([h, p], { autoAlpha: 0, y: 6, duration: 0.35, stagger: 0.05 });
      }
    },
    { dependencies: [mood, headline], scope },
  );

  if (mood === "loading") {
    return (
      <div className="space-y-4 pt-2">
        <Skeleton className="h-14 w-80" />
        <Skeleton className="h-4 w-[28rem]" />
      </div>
    );
  }

  return (
    <div ref={scope} className="flex items-end justify-between gap-8 pt-2">
      <div className="min-w-0">
        <h1
          key={headline}
          className={cn(
            "display text-[76px] font-[800]",
            mood === "alert" && "text-sting-text",
            mood === "missing" && "text-honey-text",
          )}
        >
          {headline}
        </h1>
        <p key={sub} className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
          {sub}
        </p>
      </div>
      {action && <div className="shrink-0 pb-2">{action}</div>}
    </div>
  );
}

function Activity({ alerts, tokens }: { alerts: Alert[]; tokens: Map<string, Token> }) {
  return (
    <Section
      title="Recent activity"
      aside={
        alerts.length > 0 && (
          <Link to="/alerts" search={{ view: "all" }} className="font-medium text-honey-text hover:underline">
            All alerts
          </Link>
        )
      }
    >
      {alerts.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong px-5 py-6 text-ui text-ink-2">
          No alerts yet. Use <strong className="text-ink">Test</strong> on the Tokens page to see what one looks like, or read one of
          your decoys from a terminal.
        </p>
      ) : (
        <ol className="divide-y divide-line">
          {alerts.map((a) => {
            const t = tokens.get(a.token_id);
            const open = !a.acknowledged && !a.is_test;
            return (
              <li key={a.id}>
                <Link
                  to="/alerts/$id"
                  params={{ id: a.id }}
                  className="group grid grid-cols-[14px_118px_minmax(0,1fr)_auto] items-center gap-3 py-2.5 transition-colors hover:bg-raised/50"
                >
                  <span className={cn("h-1.5 w-1.5 justify-self-center rounded-full", open ? "bg-sting" : "bg-transparent")} />
                  <span className="whitespace-nowrap text-[12.5px] tabular-nums text-ink-3">{clock(a.triggered_at)}</span>
                  <AlertLine alert={a} label={targetLabel(a, t)} strong={open} />
                  {a.is_test ? (
                    <span className="text-[12px] text-ink-3">test</span>
                  ) : (
                    <SeverityTag severity={a.severity} />
                  )}
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}

export function AlertLine({ alert, label, strong }: { alert: Alert; label: string; strong: boolean }) {
  const { actor, rest } = alertParts(alert, label);
  return (
    <span className={cn("truncate text-ui", strong ? "text-ink" : "text-ink-2")}>
      {actor && <span className={cn("font-mono text-[11.5px]", strong && "font-semibold")}>{actor} </span>}
      {rest}
    </span>
  );
}

function Health({ tokens, selfHeal, healDelay }: { tokens: Token[]; selfHeal: boolean; healDelay: number }) {
  const { data: chain, refetch, isFetching } = useChain();
  const { data: status } = useDaemonStatus();
  const [checking, setChecking] = useState(false);
  const armed = tokens.filter((t) => t.status !== "disabled").length;
  const missing = tokens.filter((t) => t.status === "missing").length;

  const chainText = checking || (isFetching && !chain)
    ? "verifying chain"
    : !chain
      ? "not checked"
      : chain.ok
        ? `intact, ${plural(chain.length, "link")}`
        : `broken at link ${chain.tampered_at_seq}`;

  const verify = async () => {
    setChecking(true);
    const started = performance.now();
    await refetch();
    const wait = Math.max(0, 650 - (performance.now() - started));
    setTimeout(() => setChecking(false), wait);
  };

  return (
    <Section title="Health">
      <Panel className="px-4 py-1.5">
        <dl className="divide-y divide-line">
          <KV label="Alert chain">
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className={cn("h-1.5 w-1.5 rounded-full", !chain || checking ? "bg-ink-3" : chain.ok ? "bg-circuit" : "bg-sting")} />
                <ScrambleText
                  text={chainText}
                  chars="0123456789abcdef"
                  className={cn("whitespace-nowrap font-mono text-[11px]", chain && !chain.ok && !checking && "text-sting-text")}
                />
              </span>
              <button onClick={verify} disabled={checking} className="text-[12px] font-medium text-honey-text hover:underline disabled:opacity-50">
                Verify
              </button>
            </span>
          </KV>
          <KV label="Watching">
            {status?.running ? (
              <span className={cn(status.watcher_count < armed && "text-honey-text")}>
                {status.watcher_count} of {armed}
              </span>
            ) : (
              <span className="text-ink-3">starting</span>
            )}
          </KV>
          <KV label="Missing">
            {missing === 0 ? (
              <span className="text-ink-2">None</span>
            ) : (
              <Link to="/tokens" className="font-medium text-sting-text hover:underline">
                {plural(missing, "token")}
              </Link>
            )}
          </KV>
          <KV label="Self-healing">
            {selfHeal ? (
              <span>On, after {healDelay} s</span>
            ) : (
              <Link to="/autonomous" className="text-ink-2 hover:text-ink hover:underline">
                Off
              </Link>
            )}
          </KV>
          <KV label="Running for">{status ? uptime(status.uptime_secs) : "…"}</KV>
        </dl>
      </Panel>
    </Section>
  );
}

function InotifyWarning() {
  const { data: status } = useDaemonStatus();
  const limit = status?.inotify_max_watches;
  if (limit == null || limit >= 8192) return null;
  const cmd = "echo fs.inotify.max_user_watches=65536 | sudo tee /etc/sysctl.d/90-zhoneypot.conf && sudo sysctl --system";
  return (
    <Callout
      tone="warn"
      title={`Your system only allows ${limit.toLocaleString()} file watches.`}
      action={
        <Button
          size="sm"
          variant="secondary"
          icon={<Copy className="h-3.5 w-3.5" />}
          onClick={() => navigator.clipboard.writeText(cmd).then(() => toast.success("Command copied"))}
        >
          Copy fix
        </Button>
      }
    >
      Other programs can use them up and leave tokens unwatched. Raise the limit permanently:
      <code className="mt-2 block overflow-x-auto whitespace-nowrap rounded-sm bg-raised px-2.5 py-1.5 text-ink">{cmd}</code>
    </Callout>
  );
}

function Templates() {
  const qc = useQueryClient();
  const { data: templates = [] } = useQuery({ queryKey: ["templates"], queryFn: TemplatesAPI.list });
  const [result, setResult] = useState<TemplateDeployResult | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const deploy = useMutation({
    mutationFn: (id: string) => TemplatesAPI.deploy(id),
    onMutate: (id) => setPending(id),
    onSettled: () => setPending(null),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: keys.tokens });
      if (res.skipped.length > 0) setResult(res);
      if (res.created.length > 0) toast.success(`Deployed ${plural(res.created.length, "token")}`);
      else toast.error("Nothing was deployed", { description: "Every path in this template is already in use." });
    },
    onError: (e: Error) => toast.error("Deploy failed", { description: e.message }),
  });

  useGSAP(
    () => {
      if (!list.current || templates.length === 0) return;
      gsap.from(list.current.children, { autoAlpha: 0, x: -10, duration: 0.45, stagger: 0.07, delay: 0.5 });
    },
    { dependencies: [templates.length] },
  );

  return (
    <Section title="Start with a template" aside={<Link to="/create" className="font-medium text-honey-text hover:underline">Or build one by hand</Link>}>
      <ul ref={list} className="divide-y divide-line border-y border-line">
        {templates.map((t, i) => (
          <li key={t.id} className="flex items-center gap-6 py-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-3">
                <span className="heading text-[21px]">{t.name}</span>
                <span className="text-[12.5px] text-ink-3">{plural(t.token_count, "token")}</span>
              </p>
              <p className="mt-1 max-w-[70ch] text-ui text-ink-2">{t.description}</p>
            </div>
            <Button
              variant={i === 0 ? "primary" : "secondary"}
              busy={pending === t.id}
              disabled={pending !== null && pending !== t.id}
              onClick={() => deploy.mutate(t.id)}
            >
              Deploy
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12.5px] text-ink-3">
        Templates never overwrite your files. If a path is taken, ZHoneyPot picks a nearby name like credentials.bak or skips it.
      </p>

      <Dialog
        open={result !== null}
        onClose={() => setResult(null)}
        title={result && result.created.length > 0 ? "Deployed, with a few skipped" : "Nothing deployed"}
        footer={
          <Button variant="primary" onClick={() => setResult(null)}>
            Done
          </Button>
        }
      >
        {result && (
          <div className="space-y-3">
            {result.created.length > 0 && <p>{plural(result.created.length, "token")} placed and armed. These were skipped:</p>}
            <ul className="space-y-2">
              {result.skipped.map((s) => (
                <li key={s.name} className="rounded-sm bg-raised px-3 py-2">
                  <p className="font-medium text-ink">{s.name}</p>
                  <p className="text-[12.5px]">{s.reason}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Dialog>
    </Section>
  );
}

import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Callout, EmptyState, PageHeader, Panel, Section, Skeleton } from "@/components/ui/Page";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Tooltip } from "@/components/ui/Tooltip";
import { Switch } from "@/components/ui/Switch";
import { SeverityTag, Tag } from "@/components/ui/Tag";
import { keys, useTokens } from "@/hooks/queries";
import { exitRow, useFlipList } from "@/hooks/useFlipList";
import { AutonomousAPI } from "@/ipc/autonomous";
import { TokensAPI } from "@/ipc/tokens";
import { gsap, useGSAP } from "@/lib/motion";
import { kindDef, tokenName } from "@/lib/tokenKinds";
import { plural, tildify } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { AutoResponse, AutonomousSettings, ScanSuggestion, Severity } from "@/lib/types";

type Tab = "scan" | "heal" | "respond" | "anomaly";
const SETTINGS_KEY = ["autonomous-settings"] as const;

function useAutonomousSettings() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: SETTINGS_KEY, queryFn: AutonomousAPI.getSettings });
  const save = useMutation({
    mutationFn: AutonomousAPI.setSettings,
    onMutate: (next: AutonomousSettings) => {
      const prev = qc.getQueryData<AutonomousSettings>(SETTINGS_KEY);
      qc.setQueryData(SETTINGS_KEY, next);
      return { prev };
    },
    onError: (e: Error, _n, ctx) => {
      if (ctx?.prev) qc.setQueryData(SETTINGS_KEY, ctx.prev);
      toast.error("Setting not saved", { description: e.message });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: SETTINGS_KEY }),
  });
  return { settings: query.data, save: (patch: Partial<AutonomousSettings>) => query.data && save.mutate({ ...query.data, ...patch }) };
}

export function Autonomous() {
  const [tab, setTab] = useState<Tab>("scan");
  const panel = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (panel.current) gsap.fromTo(panel.current, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.3, clearProps: "transform" });
    },
    { dependencies: [tab] },
  );

  return (
    <div>
      <PageHeader
        title="Autonomous"
        lede="Let ZHoneyPot find gaps, put deleted tokens back, react to alerts and notice access at odd hours."
      />
      <Segmented<Tab>
        label="Autonomous features"
        value={tab}
        onChange={setTab}
        className="mb-8"
        options={[
          { value: "scan", label: "Find gaps" },
          { value: "heal", label: "Self-healing" },
          { value: "respond", label: "Auto-response" },
          { value: "anomaly", label: "Unusual hours" },
        ]}
      />
      <div ref={panel}>
        {tab === "scan" && <ScannerTab />}
        {tab === "heal" && <HealTab />}
        {tab === "respond" && <ResponseTab />}
        {tab === "anomaly" && <AnomalyTab />}
      </div>
    </div>
  );
}

function ScannerTab() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useRef<HTMLUListElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const [deploying, setDeploying] = useState<string | null>(null);
  const { data: scan, isFetching, refetch } = useQuery({
    queryKey: ["autonomous-scan"],
    queryFn: () => AutonomousAPI.scan(),
    staleTime: 60_000,
  });

  useFlipList(list, (scan?.suggestions ?? []).map((s) => s.suggested_path).join(","));

  useGSAP(
    () => {
      if (!meter.current || !scan) return;
      gsap.fromTo(meter.current, { scaleX: 0 }, { scaleX: scan.coverage_score, duration: 0.9, ease: "settle", delay: 0.1 });
    },
    { dependencies: [scan?.coverage_score] },
  );

  const deploy = useMutation({
    mutationFn: (s: ScanSuggestion) => TokensAPI.create(s.spec),
    onMutate: (s) => setDeploying(s.suggested_path),
    onSettled: () => setDeploying(null),
    onSuccess: async (token, s) => {
      await exitRow(list.current?.querySelector(`[data-flip-id="${CSS.escape(s.suggested_path)}"]`));
      qc.invalidateQueries({ queryKey: keys.tokens });
      await refetch();
      toast.success(`${tokenName(token)} is armed`, { description: tildify(token.path) });
    },
    onError: (e: Error) => toast.error("Couldn't deploy", { description: e.message }),
  });

  const pct = scan ? Math.round(scan.coverage_score * 100) : 0;

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-8">
        <div className="min-w-0 flex-1">
          <p className="max-w-[64ch] text-ui text-ink-2">
            Looks at which tools you use (the AWS CLI, kubectl, Docker, git projects) and suggests decoys that would fit in. It only
            suggests paths that are free, so nothing you own is overwritten.
          </p>
          {scan && (
            <div className="mt-5 max-w-md">
              <div className="flex items-baseline justify-between">
                <span className="heading text-[34px]">{pct}%</span>
                <span className="text-[12.5px] text-ink-3">{plural(scan.scanned_paths, "place")} checked</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
                <span ref={meter} className="block h-full origin-left rounded-full bg-honey" />
              </div>
              <p className="mt-1.5 text-[12.5px] text-ink-2">of the likely targets on this machine have a decoy</p>
            </div>
          )}
        </div>
        <Button variant="secondary" busy={isFetching} onClick={() => refetch()} icon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}>
          Scan again
        </Button>
      </div>

      {!scan ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : scan.suggestions.length === 0 ? (
        <EmptyState title="No gaps found">
          Every likely target for the tools on this machine already has a decoy. Scan again after installing new tools or starting new
          projects.
        </EmptyState>
      ) : (
        <ul ref={list} className="divide-y divide-line border-y border-line">
          {scan.suggestions.map((s) => {
            const def = kindDef(s.kind);
            return (
              <li key={s.suggested_path} data-flip-id={s.suggested_path} className="flex items-center gap-4 py-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-raised text-ink-2">
                  <def.icon className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-ui">
                    <span className="font-semibold">{s.spec.display_name ?? def.label}</span>
                    <Tag tone={s.confidence >= 0.9 ? "circuit" : s.confidence >= 0.8 ? "honey" : "neutral"}>
                      {s.confidence >= 0.9 ? "Strong fit" : s.confidence >= 0.8 ? "Good fit" : "Worth a try"}
                    </Tag>
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-ink-2">{s.reason}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-ink-3">{tildify(s.suggested_path)}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate({ to: "/create", search: { kind: s.kind, path: tildify(s.suggested_path) } })}
                >
                  Customize
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  busy={deploying === s.suggested_path}
                  disabled={deploying !== null && deploying !== s.suggested_path}
                  onClick={() => deploy.mutate(s)}
                  icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.25} />}
                >
                  Deploy
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function HealTab() {
  const { settings, save } = useAutonomousSettings();

  if (!settings) return <Skeleton className="h-40 w-full max-w-xl" />;

  return (
    <div className="max-w-xl space-y-6">
      <p className="text-ui text-ink-2">
        An intruder who finds a decoy may delete it to cover their tracks. With self-healing on, ZHoneyPot writes a fresh copy at the
        same path after a short wait, so the tripwire is armed again.
      </p>
      <Panel className="px-5 py-1">
        <Switch
          label="Put deleted tokens back"
          description="Checked every 30 seconds. Only tokens ZHoneyPot created are restored."
          checked={settings.self_heal_enabled}
          onChange={(v) => save({ self_heal_enabled: v })}
        />
        <div className={cn("flex items-center justify-between gap-6 border-t border-line py-3", !settings.self_heal_enabled && "opacity-50")}>
          <label htmlFor="heal-delay" className="min-w-0">
            <span className="block text-ui font-medium">Wait before restoring</span>
            <span className="block text-[12.5px] text-ink-2">Gives you time to look around first. Between 10 seconds and an hour.</span>
          </label>
          <NumberStepper
            id="heal-delay"
            ariaLabel="Seconds to wait before restoring"
            value={settings.heal_delay_secs}
            min={10}
            max={3600}
            step={10}
            suffix="seconds"
            disabled={!settings.self_heal_enabled}
            onChange={(v) => save({ heal_delay_secs: v })}
          />
        </div>
      </Panel>
    </div>
  );
}

const EMPTY_RULE = { name: "", min_severity: "warn" as Severity, lock_file: false, kill_process: false, run_script: "", tokens: [] as string[] };

function ResponseTab() {
  const qc = useQueryClient();
  const { data: tokens = [] } = useTokens();
  const { data: rules = [], isLoading } = useQuery({ queryKey: ["auto-responses"], queryFn: AutonomousAPI.listRules });
  const [form, setForm] = useState<typeof EMPTY_RULE | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useFlipList(list, rules.map((r) => r.id).join(","));

  const create = useMutation({
    mutationFn: (f: typeof EMPTY_RULE) =>
      AutonomousAPI.createRule({
        id: "",
        created_at: "",
        enabled: true,
        name: f.name.trim(),
        min_severity: f.min_severity,
        lock_file: f.lock_file,
        kill_process: f.kill_process,
        run_script: f.run_script.trim() || null,
        token_filter: f.tokens.length ? f.tokens.join(",") : null,
      } satisfies AutoResponse),
    onSuccess: (r) => {
      setForm(null);
      qc.invalidateQueries({ queryKey: ["auto-responses"] });
      toast.success(`Rule "${r.name}" is active`);
    },
    onError: (e: Error) => toast.error("Couldn't create the rule", { description: e.message }),
  });

  const remove = useMutation({
    mutationFn: AutonomousAPI.deleteRule,
    onSuccess: async (_, id) => {
      await exitRow(list.current?.querySelector(`[data-flip-id="${id}"]`));
      qc.invalidateQueries({ queryKey: ["auto-responses"] });
    },
    onError: (e: Error) => toast.error("Couldn't delete the rule", { description: e.message }),
  });

  const hasAction = form && (form.lock_file || form.kill_process || form.run_script.trim());
  const tokenNames = new Map(tokens.map((t) => [t.id, tokenName(t)]));

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-8">
        <p className="max-w-[64ch] text-ui text-ink-2">
          Rules run the moment a real alert matches. Test alerts never trigger them.
        </p>
        {!form && (
          <Button variant="primary" onClick={() => setForm({ ...EMPTY_RULE })} icon={<Plus className="h-4 w-4" strokeWidth={2.25} />}>
            New rule
          </Button>
        )}
      </div>

      {form && (
        <Panel className="space-y-6 p-6">
          <h3 className="heading text-[24px]">New rule</h3>
          <Field label="Name" htmlFor="rule-name">
            <input
              id="rule-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Lock credentials on critical"
              className="field"
              autoFocus
            />
          </Field>

          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <p className="text-ui font-medium">Runs for alerts at or above</p>
              <Segmented<Severity>
                label="Minimum severity"
                value={form.min_severity}
                onChange={(v) => setForm({ ...form, min_severity: v })}
                options={[
                  { value: "info", label: "Info" },
                  { value: "warn", label: "Warn" },
                  { value: "critical", label: "Critical" },
                ]}
              />
            </div>
            <div className="space-y-2">
              <p className="text-ui font-medium">For tokens</p>
              <div className="flex max-h-36 flex-col gap-2 overflow-y-auto pr-1">
                <Checkbox
                  checked={form.tokens.length === 0}
                  onChange={() => setForm({ ...form, tokens: [] })}
                  label="All tokens"
                />
                {tokens.map((t) => (
                  <Checkbox
                    key={t.id}
                    checked={form.tokens.includes(t.id)}
                    onChange={(on) =>
                      setForm({ ...form, tokens: on ? [...form.tokens, t.id] : form.tokens.filter((x) => x !== t.id) })
                    }
                    label={<span className="text-ink-2">{tokenName(t)}</span>}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-ui font-medium">Do this</p>
            <Checkbox
              checked={form.lock_file}
              onChange={(v) => setForm({ ...form, lock_file: v })}
              label="Lock the file"
              description="Sets permissions to 000 so nothing else can read it."
            />
            <Checkbox
              checked={form.kill_process}
              onChange={(v) => setForm({ ...form, kill_process: v })}
              label="Stop the process that touched it"
              description="Sends SIGTERM. If you open a token yourself, your own editor or shell gets stopped too."
            />
            <Field
              label="Run a command"
              htmlFor="rule-script"
              optional
              hint="Runs with sh -c. ZHONEYPOT_ALERT_ID, ZHONEYPOT_SEVERITY and ZHONEYPOT_TOKEN_PATH are set."
            >
              <input
                id="rule-script"
                value={form.run_script}
                onChange={(e) => setForm({ ...form, run_script: e.target.value })}
                placeholder="~/bin/on-honeypot.sh"
                spellCheck={false}
                className="field font-mono text-[12px]"
              />
            </Field>
          </div>

          <div className="flex items-center gap-2 border-t border-line pt-5">
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!form.name.trim() || !hasAction} busy={create.isPending} onClick={() => create.mutate(form)}>
              Create rule
            </Button>
            {form.name.trim() && !hasAction && <span className="text-[12.5px] text-ink-3">Pick at least one action.</span>}
          </div>
        </Panel>
      )}

      {isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : rules.length === 0 && !form ? (
        <EmptyState title="No rules yet">
          Without rules ZHoneyPot only alerts. A rule can lock the decoy, stop the process that read it, or run your own script, for
          example to cut the network or snapshot the machine.
        </EmptyState>
      ) : (
        <ul ref={list} className="divide-y divide-line border-y border-line">
          {rules.map((r) => {
            const targets = r.token_filter?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
            const actions = [r.lock_file && "lock the file", r.kill_process && "stop the process", r.run_script && "run a command"].filter(Boolean);
            return (
              <li key={r.id} data-flip-id={r.id} className="flex items-center gap-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-ui">
                    <span className="font-semibold">{r.name}</span>
                    {!r.enabled && <Tag>Paused</Tag>}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-ink-2">
                    On <SeverityTag severity={r.min_severity} /> or higher for{" "}
                    {targets.length === 0 ? "any token" : targets.map((id) => tokenNames.get(id) ?? "a removed token").join(", ")}:{" "}
                    {actions.join(", ")}
                  </p>
                  {r.run_script && <p className="mt-0.5 font-mono text-[11px] text-ink-3">{r.run_script}</p>}
                </div>
                <Tooltip label="Delete rule">
                  <Button
                    size="icon"
                    variant="quiet-danger"
                    aria-label={`Delete rule ${r.name}`}
                    busy={remove.isPending && remove.variables === r.id}
                    onClick={() => remove.mutate(r.id)}
                    icon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                  />
                </Tooltip>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_LONG = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

function AnomalyTab() {
  const { settings, save } = useAutonomousSettings();
  const { data: tokens = [] } = useTokens();
  const [selected, setSelected] = useState<string>("");
  const charts = useRef<HTMLDivElement>(null);
  const tokenId = selected || tokens[0]?.id || "";

  const { data: baseline, isFetching } = useQuery({
    queryKey: ["baseline", tokenId],
    queryFn: () => AutonomousAPI.getBaseline(tokenId),
    enabled: !!tokenId,
  });

  useGSAP(
    () => {
      if (!charts.current || !baseline) return;
      gsap.fromTo(
        charts.current.querySelectorAll("[data-bar]"),
        { scaleY: 0 },
        { scaleY: 1, transformOrigin: "50% 100%", duration: 0.6, ease: "settle", stagger: { each: 0.015, from: "start" } },
      );
    },
    { dependencies: [baseline?.token_id, baseline?.total_accesses], scope: charts },
  );

  const nowHour = new Date().getHours();
  const nowDay = (new Date().getDay() + 6) % 7;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-10">
        <p className="max-w-[64ch] text-ui text-ink-2">
          ZHoneyPot remembers when each token is usually touched. Once a token has five recorded accesses, anything at an hour or on a
          day that makes up less than 5% of its history raises the alert one severity level. A read at 3 a.m. on a file only your
          backup job opens at noon stands out.
        </p>
        {settings && (
          <Panel className="self-start px-4">
            <Switch
              label="Raise severity for unusual times"
              checked={settings.anomaly_detection_enabled}
              onChange={(v) => save({ anomaly_detection_enabled: v })}
            />
          </Panel>
        )}
      </div>

      {tokens.length === 0 ? (
        <Callout tone="info" title="No tokens to learn from yet.">
          <Link to="/create" className="font-medium text-honey-text hover:underline">
            Create a token
          </Link>{" "}
          and its access pattern will show up here.
        </Callout>
      ) : (
        <Section
          title="Access pattern"
          aside={
            <Select
              ariaLabel="Token"
              className="w-72"
              value={tokenId || null}
              onChange={setSelected}
              options={tokens.map((t) => {
                const Icon = kindDef(t.kind).icon;
                return { value: t.id, label: tokenName(t), hint: tildify(t.path), icon: <Icon className="h-3.5 w-3.5" strokeWidth={1.75} /> };
              })}
            />
          }
        >
          {!baseline && !isFetching ? (
            <p className="rounded-md border border-dashed border-line-strong px-5 py-6 text-ui text-ink-2">
              Nothing recorded for this token yet. Its pattern builds up from real accesses; test alerts don't count.
            </p>
          ) : baseline ? (
            <div ref={charts} className="space-y-8">
              <p className="text-ui text-ink-2">
                <span className="font-semibold text-ink">{plural(baseline.total_accesses, "access", "accesses")}</span> recorded.{" "}
                {baseline.total_accesses >= 5 ? (
                  <span className="text-circuit-text">Unusual-time detection is active for this token.</span>
                ) : (
                  <span>{5 - baseline.total_accesses} more before unusual-time detection starts.</span>
                )}
              </p>
              <Histogram values={baseline.hour_histogram} labels={(i) => (i % 6 === 0 ? `${String(i).padStart(2, "0")}:00` : "")} name={(i) => `${String(i).padStart(2, "0")}:00 to ${String((i + 1) % 24).padStart(2, "0")}:00`} current={nowHour} title="By hour of day" />
              <Histogram values={baseline.day_histogram} labels={(i) => DAYS[i]} name={(i) => DAYS_LONG[i]} current={nowDay} title="By day of week" compact />
            </div>
          ) : (
            <Skeleton className="h-48 w-full" />
          )}
        </Section>
      )}
    </div>
  );
}

function Histogram({
  values,
  labels,
  current,
  title,
  compact,
  name,
}: {
  values: number[];
  labels: (i: number) => string;
  current: number;
  title: string;
  compact?: boolean;
  name: (i: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0) || 1;
  return (
    <figure>
      <figcaption className="mb-3 flex items-baseline justify-between gap-4 text-ui">
        <span className="font-medium">{title}</span>
        <span className="text-[12.5px] tabular-nums text-ink-2">
          {hover !== null ? `${name(hover)}: ${plural(values[hover], "access", "accesses")}` : ""}
        </span>
      </figcaption>
      <div className={cn("flex items-end gap-[3px]", compact ? "h-20 max-w-md" : "h-28")} onMouseLeave={() => setHover(null)}>
        {values.map((v, i) => {
          const rare = v / total < 0.05;
          return (
            <div key={i} className="flex h-full flex-1 cursor-default flex-col justify-end" onMouseEnter={() => setHover(i)}>
              <div
                data-bar
                className={cn(
                  "w-full rounded-t-[2px] transition-[filter] duration-100",
                  v === 0 ? "h-px bg-line-strong" : rare ? "bg-ink-3" : "bg-honey",
                  i === current && "outline outline-1 outline-offset-1 outline-ink-2",
                  hover === i && "brightness-125",
                )}
                style={v > 0 ? { height: `${Math.max(4, (v / max) * 100)}%` } : undefined}
              />
            </div>
          );
        })}
      </div>
      <div className={cn("mt-1.5 flex gap-[3px] text-[11px] tabular-nums text-ink-3", compact && "max-w-md")}>
        {values.map((_, i) => (
          <span key={i} className="flex-1 whitespace-nowrap">
            {labels(i)}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Grey bars are rare enough that an access there counts as unusual. The outlined bar is now.</p>
    </figure>
  );
}

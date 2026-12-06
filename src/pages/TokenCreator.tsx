import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Tooltip } from "@/components/ui/Tooltip";
import { PageHeader, Panel, KV } from "@/components/ui/Page";
import { keys } from "@/hooks/queries";
import { TokensAPI } from "@/ipc/tokens";
import { Flip, gsap, useGSAP } from "@/lib/motion";
import { kindDef, TOKEN_KINDS } from "@/lib/tokenKinds";
import type { TokenKindDef } from "@/lib/tokenKinds";
import { tildify } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PathCheck, Severity, TokenKind } from "@/lib/types";

type Step = 1 | 2 | 3;
const STEPS = ["Choose a decoy", "Place it", "Deploy"];

const SEVERITY_HELP: Record<Severity, string> = {
  info: "Logged and shown in the inbox. No desktop notification urgency.",
  warn: "Normal notification. Right for most tokens.",
  critical: "Urgent notification. Use for credentials an attacker would act on immediately.",
};

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function pathProblem(c: PathCheck | undefined): string | null {
  if (!c) return null;
  if (!c.absolute) return "Use a full path that starts with / or ~/.";
  if (c.tracked) return "A token already watches this path.";
  if (c.exists) return "Something already exists here. ZHoneyPot never overwrites files, so pick a free path.";
  if (!c.writable) return "You don't have permission to create files here.";
  return null;
}

export function TokenCreator() {
  const search = useSearch({ from: "/create" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>(search.kind ? 2 : 1);
  const [dir, setDir] = useState(1);
  const [kind, setKind] = useState<TokenKind | null>(search.kind ?? null);
  const [path, setPath] = useState(search.path ?? "");
  const [name, setName] = useState("");
  const [severity, setSeverity] = useState<Severity>("warn");
  const [content, setContent] = useState("");
  const [appName, setAppName] = useState("");
  const flipState = useRef<Flip.FlipState | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);

  const def = kind ? kindDef(kind) : null;
  const debouncedPath = useDebounced(path.trim(), 250);

  const check = useQuery({
    queryKey: ["path-check", debouncedPath],
    queryFn: () => TokensAPI.checkPath(debouncedPath),
    enabled: debouncedPath.length > 0,
    staleTime: 2000,
  });
  const suggestionChecks = useQueries({
    queries: (def?.paths ?? []).map((p) => ({
      queryKey: ["path-check", p],
      queryFn: () => TokensAPI.checkPath(p),
      staleTime: 2000,
    })),
  });

  const problem = debouncedPath === path.trim() ? pathProblem(check.data) : null;
  const pathOk = path.trim().length > 0 && debouncedPath === path.trim() && !!check.data && !problem;

  const create = useMutation({
    mutationFn: () => {
      const metadata: Record<string, unknown> = {};
      if (def?.acceptsContent && content.trim()) metadata.content = content;
      if (kind === "dotenv" && appName.trim()) metadata.app_name = appName.trim();
      return TokensAPI.create({
        kind: kind!,
        path: path.trim(),
        display_name: name.trim() || null,
        metadata,
        severity,
        callback_url: null,
      });
    },
    onSuccess: (token) => {
      qc.invalidateQueries({ queryKey: keys.tokens });
      toast.success(`${name.trim() || def?.label} is armed`, { description: tildify(token.path) });
    },
    onError: (e: Error) => toast.error("Couldn't deploy the token", { description: e.message }),
  });

  const go = (next: Step) => {
    setDir(next > step ? 1 : -1);
    setStep(next);
  };

  const pick = (k: TokenKindDef) => {
    const el = body.current?.querySelector(`[data-flip-id="kind-${k.kind}"]`);
    flipState.current = el ? Flip.getState(el) : null;
    if (k.kind !== kind) {
      setPath("");
      setContent("");
      setAppName("");
      setSeverity(k.realism >= 5 ? "critical" : "warn");
    }
    setKind(k.kind);
    go(2);
  };

  useLayoutEffect(() => {
    if (!body.current) return;
    const panel = body.current.querySelector("[data-step-panel]");
    if (flipState.current && step === 2) {
      const target = body.current.querySelector(`[data-flip-id="kind-${kind}"]`);
      if (target) Flip.from(flipState.current, { targets: target, duration: 0.55, ease: "settle", scale: true, absolute: true });
      flipState.current = null;
      if (panel) gsap.from(panel.querySelectorAll("[data-rise]"), { autoAlpha: 0, y: 10, duration: 0.4, stagger: 0.05, delay: 0.15 });
    } else if (panel) {
      gsap.fromTo(panel, { autoAlpha: 0, x: 22 * dir }, { autoAlpha: 1, x: 0, duration: 0.36, ease: "settle", clearProps: "transform" });
    }
  }, [step, kind, dir]);

  const created = create.data;
  useLayoutEffect(() => {
    if (!created) return;
    const check = body.current?.querySelector("[data-check]");
    const tl = gsap.timeline({ onComplete: () => navigate({ to: "/tokens", search: { focus: created.id } }) });
    if (check) tl.fromTo(check, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.45, ease: "power2.out" });
    tl.to({}, { duration: 0.4 });
    return () => {
      tl.kill();
    };
  }, [created, navigate]);

  useGSAP(
    () => {
      if (!progress.current) return;
      gsap.to(progress.current, { scaleX: (step - 1) / 2, duration: 0.55, ease: "settle" });
    },
    { dependencies: [step] },
  );

  return (
    <div ref={body}>
      <PageHeader
        title="New token"
        lede="Pick a decoy, put it somewhere an intruder would look, and ZHoneyPot starts watching it the moment it's written."
      />

      <ol className="relative mb-8 grid grid-cols-3" aria-label="Progress">
        <span className="absolute left-[12px] right-[calc(33.33%-12px)] top-[11px] h-px bg-line" aria-hidden />
        <span
          ref={progress}
          className="absolute left-[12px] right-[calc(33.33%-12px)] top-[11px] h-px origin-left scale-x-0 bg-honey"
          aria-hidden
        />
        {STEPS.map((label, i) => {
          const n = (i + 1) as Step;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label} className="relative flex items-center" aria-current={current ? "step" : undefined}>
              <button
                type="button"
                disabled={n > step || (n === 2 && !kind)}
                onClick={() => go(n)}
                className={cn(
                  "relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-[11.5px] font-bold tabular-nums transition-colors duration-300",
                  current && "border-honey bg-honey text-honey-ink",
                  done && "border-honey bg-ground text-honey-text",
                  !current && !done && "border-line-strong bg-ground text-ink-3",
                )}
              >
                {n}
              </button>
              <span className={cn("relative z-10 bg-ground pl-3 pr-3 text-ui font-medium", current ? "text-ink" : "text-ink-3")}>{label}</span>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <div data-step-panel className="grid grid-cols-2 gap-x-6">
          {TOKEN_KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              onClick={() => pick(k)}
              className={cn(
                "group flex items-start gap-3.5 border-b border-line px-2 py-3.5 text-left transition-colors duration-150 hover:bg-raised/50",
                kind === k.kind && "bg-honey-wash",
              )}
            >
              <span
                data-flip-id={`kind-${k.kind}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-raised text-ink-2 transition-colors group-hover:text-honey-text"
              >
                <k.icon className="h-5 w-5" strokeWidth={1.6} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-3">
                  <span className="text-ui font-semibold text-ink">{k.label}</span>
                  <Realism value={k.realism} />
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{k.description}</span>
              </span>
            </button>
          ))}
          <p className="col-span-2 pt-4 text-[12.5px] text-ink-3">
            The bars show how hard each decoy is to tell apart from the real thing on inspection.
          </p>
        </div>
      )}

      {step === 2 && def && (
        <div data-step-panel className="grid grid-cols-[minmax(0,1fr)_260px] gap-12">
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <span data-flip-id={`kind-${def.kind}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-honey text-honey-ink">
                <def.icon className="h-7 w-7" strokeWidth={1.6} />
              </span>
              <div data-rise>
                <p className="heading text-[26px]">{def.label}</p>
                <p className="text-ui text-ink-2">{def.description}</p>
              </div>
            </div>

            <div data-rise>
              <Field
                label={def.isDirectory ? "Where to create the repository" : "Where to put the file"}
                htmlFor="path"
                error={problem}
                hint={
                  pathOk ? (
                    <span className="text-circuit-text">Free. ZHoneyPot will create {def.isDirectory ? "the repository" : "this file"} here.</span>
                  ) : (
                    "A path that looks natural on a real workstation works best."
                  )
                }
              >
                <input
                  id="path"
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder={def.paths.find((_, i) => !pathProblem(suggestionChecks[i]?.data)) ?? def.paths[0]}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={!!problem}
                  className="field font-mono text-[12.5px]"
                  autoFocus
                />
              </Field>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {def.paths.map((p, i) => {
                  const reason = pathProblem(suggestionChecks[i]?.data);
                  const taken = !!reason;
                  const selected = path.trim() === p;
                  const chip = (
                    <button
                      key={p}
                      type="button"
                      disabled={taken}
                      onClick={() => setPath(p)}
                      className={cn(
                        "rounded-sm border px-2 py-1 font-mono text-[11.5px] transition-colors duration-150",
                        selected
                          ? "border-honey bg-honey-wash text-honey-text"
                          : "border-line bg-sunken text-ink-2 hover:border-line-strong hover:text-ink",
                        taken && "cursor-not-allowed text-ink-3 line-through opacity-60 hover:border-line hover:text-ink-3",
                      )}
                    >
                      {p}
                    </button>
                  );
                  return taken ? (
                    <Tooltip key={p} label={reason}>
                      {chip}
                    </Tooltip>
                  ) : (
                    chip
                  );
                })}
              </div>
            </div>

            <div data-rise>
              <Field label="Name" htmlFor="name" optional hint="Shown in alerts and notifications. Defaults to the decoy type.">
                <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={def.label} className="field" />
              </Field>
            </div>

            {kind === "dotenv" && (
              <div data-rise>
                <Field label="Project name" htmlFor="app" optional hint="Used in the fake database name and URLs so the file fits its folder.">
                  <input id="app" value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="internal-api" className="field" />
                </Field>
              </div>
            )}

            {def.acceptsContent && (
              <div data-rise>
                <Field label="File content" htmlFor="content" optional hint="Leave empty for a generic internal config with fake database and API credentials.">
                  <textarea
                    id="content"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    rows={7}
                    spellCheck={false}
                    placeholder={"# VPN credentials\nuser=ops-admin\npassword=..."}
                    className="field resize-none font-mono text-[12px]"
                  />
                </Field>
              </div>
            )}

            <div data-rise className="space-y-2">
              <p className="text-ui font-medium">When it's touched</p>
              <Segmented
                label="Severity"
                value={severity}
                onChange={setSeverity}
                options={[
                  { value: "info", label: "Info" },
                  { value: "warn", label: "Warn" },
                  { value: "critical", label: "Critical" },
                ]}
              />
              <p className="text-[12.5px] text-ink-2">{SEVERITY_HELP[severity]}</p>
            </div>

            <div data-rise className="flex gap-2 pt-2">
              <Button variant="ghost" onClick={() => go(1)} icon={<ArrowLeft className="h-4 w-4" strokeWidth={2} />}>
                Back
              </Button>
              <Button variant="primary" disabled={!pathOk} onClick={() => go(3)}>
                Review
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </Button>
            </div>
          </div>

          <aside data-rise className="space-y-2 border-l border-line pl-6 pt-1 text-ui">
            <p className="font-semibold">What an alert means</p>
            <p className="text-ink-2">{def.signal}</p>
            {def.isDirectory && (
              <p className="pt-2 text-ink-2">Every file in the repository is watched, including the history inside .git.</p>
            )}
          </aside>
        </div>
      )}

      {step === 3 && def && (
        <div data-step-panel className="max-w-xl space-y-6">
          <Panel className="px-5 py-2">
            <dl className="divide-y divide-line">
              <KV label="Decoy">
                <span className="flex items-center gap-2">
                  <def.icon className="h-4 w-4 text-ink-2" strokeWidth={1.75} />
                  {def.label}
                </span>
              </KV>
              <KV label="Path" mono>{path.trim()}</KV>
              <KV label="Name">{name.trim() || <span className="text-ink-3">{def.label}</span>}</KV>
              <KV label="Severity" className="capitalize">{severity}</KV>
              {def.acceptsContent && <KV label="Content">{content.trim() ? `${content.split("\n").length} lines of your own` : "Generic config"}</KV>}
            </dl>
          </Panel>
          <p className="text-ui text-ink-2">
            The {def.isDirectory ? "repository" : "file"} is written with owner-only permissions and watched straight away. Anything that
            reads, changes, moves or deletes it raises an alert.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => go(2)} disabled={create.isPending || create.isSuccess} icon={<ArrowLeft className="h-4 w-4" strokeWidth={2} />}>
              Back
            </Button>
            <Button variant="primary" size="lg" busy={create.isPending} disabled={create.isSuccess} onClick={() => create.mutate()}>
              {create.isSuccess ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                    <path data-check d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Armed
                </>
              ) : (
                "Deploy token"
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Realism({ value }: { value: number }) {
  return (
    <span className="inline-flex items-end gap-[3px]" role="img" aria-label={`Realism ${value} of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-[1px]", i < value ? "bg-honey" : "bg-line-strong")}
          style={{ height: 5 + i * 2 }}
        />
      ))}
    </span>
  );
}

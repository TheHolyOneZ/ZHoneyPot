import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { ChevronRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout, PageHeader } from "@/components/ui/Page";
import { SELFTEST_PROGRESS } from "@/ipc/events";
import { SelfTestAPI } from "@/ipc/selftest";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";
import type { TestResult } from "@/lib/types";

const EXPECTED = 26;

const GROUPS: [string, string][] = [
  ["Core DB", "The database answers and settings survive a round trip."],
  ["Token Generators", "All nine file-based decoy types generate content in the right format."],
  ["Disk I/O", "A token can be written and read back byte for byte."],
  ["File Watcher", "Reading a canary file fires an inotify event within 1.5 s."],
  ["Token DB", "A token record can be stored."],
  ["Alert Pipeline", "An alert can be raised and read back."],
  ["Hash Chain", "The alert is sealed into the chain and the chain still verifies."],
  ["Anomaly Detection", "Access times are recorded into a baseline."],
  ["Auto-Response", "Rules can be created, listed and deleted."],
  ["Self-Heal", "A missing token can be queued for restoring."],
  ["Cleanup", "Everything the test created is removed again."],
];

export function SelfTest() {
  const [results, setResults] = useState<TestResult[]>([]);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const unlisten = useRef<(() => void) | null>(null);

  const run = useMutation({
    mutationFn: SelfTestAPI.run,
    onSettled: () => setPhase("done"),
  });

  const start = async () => {
    unlisten.current?.();
    setResults([]);
    setOpen(new Set());
    setPhase("running");
    unlisten.current = await listen<TestResult>(SELFTEST_PROGRESS, ({ payload }) => {
      setResults((prev) => [...prev, payload]);
      if (!payload.passed) setOpen((prev) => new Set(prev).add(payload.name));
    });
    run.mutate();
  };

  useEffect(() => () => unlisten.current?.(), []);

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  const totalMs = results.reduce((a, r) => a + r.duration_ms, 0);

  return (
    <div>
      <PageHeader
        title="Self-test"
        lede="Runs ZHoneyPot end to end against the live database using throwaway files in /tmp. Your tokens and alerts are left alone."
      />

      <div className="grid grid-cols-[220px_minmax(0,1fr)] gap-12">
        <div className="space-y-5">
          <Ring done={results.length} passed={passed} phase={phase} />
          <Button
            variant="primary"
            size="lg"
            className="w-full justify-center"
            busy={phase === "running"}
            onClick={start}
            icon={<FlaskConical className="h-4 w-4" strokeWidth={2} />}
          >
            {phase === "running" ? "Running" : phase === "done" ? "Run again" : "Run self-test"}
          </Button>
          {phase === "done" && (
            <p className={cn("text-ui", failed === 0 ? "text-circuit-text" : "text-sting-text")}>
              {failed === 0
                ? `All ${results.length} checks passed in ${totalMs} ms.`
                : `${failed} of ${results.length} checks failed. Open them for details.`}
            </p>
          )}
        </div>

        <div className="min-w-0">
          {run.error && (
            <Callout tone="danger" title="The self-test stopped early." className="mb-6">
              {run.error.message}
            </Callout>
          )}
          {phase === "idle" ? (
            <dl className="divide-y divide-line border-y border-line">
              {GROUPS.map(([g, d]) => (
                <div key={g} className="grid grid-cols-[160px_minmax(0,1fr)] gap-6 py-2.5 text-ui">
                  <dt className="font-medium">{g}</dt>
                  <dd className="text-ink-2">{d}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="space-y-6">
              {GROUPS.map(([g]) => {
                const rows = results.filter((r) => r.group === g);
                if (rows.length === 0) return null;
                return (
                  <section key={g}>
                    <h3 className="mb-1 text-[12.5px] font-semibold text-ink-3">{g}</h3>
                    <ul className="divide-y divide-line">
                      {rows.map((r) => (
                        <Row
                          key={r.name}
                          r={r}
                          open={open.has(r.name)}
                          onToggle={() =>
                            setOpen((prev) => {
                              const next = new Set(prev);
                              if (next.has(r.name)) next.delete(r.name);
                              else next.add(r.name);
                              return next;
                            })
                          }
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Ring({ done, passed, phase }: { done: number; passed: number; phase: "idle" | "running" | "done" }) {
  const arc = useRef<SVGCircleElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const counter = useRef({ v: 0 });
  const failed = done - passed;
  const target = phase === "done" ? done || EXPECTED : EXPECTED;

  useGSAP(
    () => {
      if (!arc.current || !num.current) return;
      const pct = Math.min(100, (done / target) * 100);
      gsap.to(arc.current, { drawSVG: `0% ${pct}%`, duration: 0.45, ease: "settle", overwrite: "auto" });
      gsap.to(counter.current, {
        v: passed,
        duration: 0.4,
        ease: "power1.out",
        snap: { v: 1 },
        overwrite: "auto",
        onUpdate: () => {
          if (num.current) num.current.textContent = String(counter.current.v);
        },
      });
    },
    { dependencies: [done, passed, target] },
  );

  useGSAP(
    () => {
      if (phase === "done" && arc.current) {
        gsap.fromTo(arc.current.parentElement, { scale: 1.06 }, { scale: 1, transformOrigin: "50% 50%", duration: 0.7, ease: "elastic.out(1, 0.4)" });
      }
    },
    { dependencies: [phase] },
  );

  const stroke = phase === "done" ? (failed === 0 ? "var(--circuit)" : "var(--sting)") : "var(--honey)";

  return (
    <div className="relative mx-auto h-[180px] w-[180px]">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="44" fill="none" stroke="var(--raised)" strokeWidth="5" />
        <circle ref={arc} cx="50" cy="50" r="44" fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" style={{ strokeDasharray: "0 999" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span ref={num} className="display text-[54px] font-[800] tabular-nums">
          0
        </span>
        <span className="text-[12px] text-ink-3">{phase === "idle" ? `of ${EXPECTED} checks` : `passed of ${target}`}</span>
      </div>
    </div>
  );
}

function Row({ r, open, onToggle }: { r: TestResult; open: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLLIElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const hasDetail = !!(r.detail || r.error);

  useGSAP(() => {
    gsap.from(ref.current, { autoAlpha: 0, x: -8, duration: 0.3, ease: "settle" });
  });

  useGSAP(
    () => {
      if (!detail.current) return;
      gsap.fromTo(detail.current, { height: 0, autoAlpha: 0 }, { height: "auto", autoAlpha: 1, duration: 0.28, ease: "settle" });
    },
    { dependencies: [open] },
  );

  return (
    <li ref={ref}>
      <button
        type="button"
        onClick={hasDetail ? onToggle : undefined}
        aria-expanded={hasDetail ? open : undefined}
        className={cn("flex w-full items-center gap-3 py-2 text-left text-ui", hasDetail && "hover:text-ink")}
      >
        <span className={cn("h-2 w-2 shrink-0 rounded-full", r.passed ? "bg-circuit" : "bg-sting")} />
        <span className={cn("flex-1", !r.passed && "font-semibold text-sting-text")}>{r.name}</span>
        <span className="text-[12px] tabular-nums text-ink-3">{r.duration_ms} ms</span>
        {hasDetail && (
          <ChevronRight className={cn("h-3.5 w-3.5 text-ink-3 transition-transform duration-200", open && "rotate-90")} strokeWidth={2} />
        )}
      </button>
      {open && hasDetail && (
        <div ref={detail} className="overflow-hidden">
          <p className={cn("mb-2 ml-5 rounded-sm bg-sunken px-3 py-2 font-mono text-[11.5px] leading-relaxed break-all", r.passed ? "text-ink-2" : "text-sting-text")}>
            {r.error ?? r.detail}
          </p>
        </div>
      )}
    </li>
  );
}

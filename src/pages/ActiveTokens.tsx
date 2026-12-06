import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { CheckSquare, Ellipsis, FlaskConical, FolderOpen, Plus, Trash2, X } from "lucide-react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { RemovalDialog } from "@/components/RemovalDialog";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Menu } from "@/components/ui/Menu";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/Page";
import { SeverityDot, StatusTag } from "@/components/ui/Tag";
import { Tooltip } from "@/components/ui/Tooltip";
import { useTokens } from "@/hooks/queries";
import { useFlipList } from "@/hooks/useFlipList";
import { TokensAPI } from "@/ipc/tokens";
import { ago, plural, tildify } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/motion";
import { kindDef, tokenName } from "@/lib/tokenKinds";
import { cn } from "@/lib/cn";
import type { Token } from "@/lib/types";

const SEVERITY_WORD = { info: "Info", warn: "Warn", critical: "Critical" } as const;
const GRID = "grid grid-cols-[28px_minmax(0,1fr)_96px_92px_128px_112px] items-center gap-4";

export function ActiveTokens() {
  const { data: tokens, isLoading } = useTokens();
  const { focus } = useSearch({ from: "/tokens" });
  const navigate = useNavigate();
  const list = useRef<HTMLUListElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [doomed, setDoomed] = useState<Token[]>([]);
  const [testing, setTesting] = useState<Set<string>>(new Set());

  const all = tokens ?? [];
  useFlipList(list, all.map((t) => t.id).join(","));

  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(all.map((t) => t.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [tokens]);

  const selectedTokens = useMemo(() => all.filter((t) => selected.has(t.id)), [all, selected]);
  const allChecked = all.length > 0 && selected.size === all.length ? true : selected.size > 0 ? "mixed" : false;

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const test = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await TokensAPI.testTrigger(id);
      return ids;
    },
    onMutate: (ids) => setTesting(new Set(ids)),
    onSettled: () => setTimeout(() => setTesting(new Set()), 400),
    onError: (e: Error) => toast.error("Test alert failed", { description: e.message }),
  });

  useGSAP(
    () => {
      if (!bar.current) return;
      if (selected.size > 0) {
        gsap.to(bar.current, { autoAlpha: 1, y: 0, duration: 0.32, ease: "settle", overwrite: "auto" });
      } else {
        gsap.to(bar.current, { autoAlpha: 0, y: 16, duration: 0.18, ease: "power2.in", overwrite: "auto" });
      }
    },
    { dependencies: [selected.size > 0] },
  );

  useEffect(() => {
    if (!focus || !tokens) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-flip-id="${focus}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    const flash = row.querySelector(".flash");
    if (flash) gsap.fromTo(flash, { autoAlpha: 1 }, { autoAlpha: 0, duration: 1.8, delay: 0.4, ease: "power1.in" });
    navigate({ to: "/tokens", search: {}, replace: true });
  }, [focus, tokens, navigate]);

  const exitRows = (ids: string[]) =>
    new Promise<void>((resolve) => {
      const rows = ids.map((id) => list.current?.querySelector(`[data-flip-id="${id}"]`)).filter(Boolean) as Element[];
      if (rows.length === 0) return resolve();
      gsap.to(rows, { autoAlpha: 0, x: 16, duration: 0.22, ease: "power2.in", stagger: 0.03, onComplete: () => resolve() });
    });

  return (
    <div>
      <PageHeader
        title="Tokens"
        lede="Every decoy ZHoneyPot is watching. Use Test to send a harmless alert through the whole pipeline: inbox, desktop notification and webhook."
        actions={
          <>
            {all.length > 0 && (
              <Menu
                items={[
                  {
                    key: "select",
                    label: "Select all",
                    icon: <CheckSquare className="h-3.5 w-3.5" />,
                    onSelect: () => setSelected(new Set(all.map((t) => t.id))),
                  },
                  {
                    key: "test-all",
                    label: "Test every token",
                    icon: <FlaskConical className="h-3.5 w-3.5" />,
                    onSelect: () => test.mutate(all.map((t) => t.id)),
                  },
                  {
                    key: "remove-all",
                    label: "Remove all tokens…",
                    hint: "Deletes every decoy ZHoneyPot placed",
                    icon: <Trash2 className="h-3.5 w-3.5" />,
                    danger: true,
                    onSelect: () => setDoomed(all),
                  },
                ]}
                trigger={(p) => (
                  <Button {...p} variant="ghost" size="icon" aria-label="More actions" icon={<Ellipsis className="h-4 w-4" strokeWidth={2} />} />
                )}
              />
            )}
            <Link to="/create">
              <Button variant="primary" icon={<Plus className="h-4 w-4" strokeWidth={2.25} />}>
                New token
              </Button>
            </Link>
          </>
        }
      />

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          title="No tokens yet"
          action={
            <div className="flex gap-2">
              <Link to="/create">
                <Button variant="primary">Create a token</Button>
              </Link>
              <Link to="/">
                <Button variant="ghost">Use a template</Button>
              </Link>
            </div>
          }
        >
          A token is a fake credential file that nothing legitimate should ever open. Place a few where an intruder would look, and
          ZHoneyPot tells you the moment one is touched.
        </EmptyState>
      ) : (
        <>
          <div className={cn(GRID, "border-b border-line px-3 pb-2 text-[12px] font-medium text-ink-3")}>
            <Checkbox
              checked={allChecked}
              onChange={(v) => setSelected(v ? new Set(all.map((t) => t.id)) : new Set())}
              ariaLabel={allChecked === true ? "Deselect all tokens" : "Select all tokens"}
            />
            <span>Token</span>
            <span>Status</span>
            <span>Severity</span>
            <span>Last touched</span>
            <span className="text-right">Actions</span>
          </div>
          <ul ref={list} className="divide-y divide-line">
            {all.map((t) => {
              const def = kindDef(t.kind);
              const Icon = def.icon;
              const isSelected = selected.has(t.id);
              return (
                <li
                  key={t.id}
                  data-flip-id={t.id}
                  className={cn(GRID, "group relative rounded-sm px-3 py-3 transition-colors", isSelected ? "bg-honey-wash" : "hover:bg-raised/40")}
                >
                  <span className="flash pointer-events-none invisible absolute inset-0 rounded-sm bg-honey-wash" aria-hidden />
                  <Checkbox checked={isSelected} onChange={(v) => toggle(t.id, v)} ariaLabel={`Select ${tokenName(t)}`} />
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-raised text-ink-2">
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-ui font-semibold text-ink">{tokenName(t)}</p>
                      <p className="truncate font-mono text-[11px] text-ink-3" data-copy={t.path} data-copy-label="path">
                        {tildify(t.path)}
                      </p>
                    </div>
                  </div>
                  <span>
                    <StatusTag status={t.status} />
                  </span>
                  <span className="flex items-center gap-2 text-ui text-ink-2">
                    <SeverityDot severity={t.severity} />
                    {SEVERITY_WORD[t.severity]}
                  </span>
                  <span className={cn("text-ui", t.last_triggered_at ? "text-ink" : "text-ink-3")}>{ago(t.last_triggered_at)}</span>
                  <div className="flex justify-end gap-0.5">
                    <Tooltip label="Send a test alert">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Send a test alert for ${tokenName(t)}`}
                        busy={testing.has(t.id)}
                        onClick={() => test.mutate([t.id])}
                        icon={<FlaskConical className="h-4 w-4" strokeWidth={1.75} />}
                      />
                    </Tooltip>
                    <Tooltip label={t.status === "missing" ? "The file is missing" : "Show in file manager"}>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Show ${tokenName(t)} in file manager`}
                        disabled={t.status === "missing"}
                        onClick={() =>
                          revealItemInDir(t.path).catch((e) => toast.error("Couldn't open the file manager", { description: String(e) }))
                        }
                        icon={<FolderOpen className="h-4 w-4" strokeWidth={1.75} />}
                      />
                    </Tooltip>
                    <Tooltip label="Remove token">
                      <Button
                        size="icon"
                        variant="quiet-danger"
                        aria-label={`Remove ${tokenName(t)}`}
                        onClick={() => setDoomed([t])}
                        icon={<Trash2 className="h-4 w-4" strokeWidth={1.75} />}
                      />
                    </Tooltip>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="pointer-events-none sticky bottom-5 z-20 mt-6 flex justify-center">
        <div
          ref={bar}
          className="pointer-events-auto invisible flex items-center gap-1 rounded-lg border border-line-strong bg-surface py-1.5 pl-4 pr-1.5 shadow-pop"
          role="toolbar"
          aria-label="Selected tokens"
        >
          <span className="mr-3 text-ui font-semibold tabular-nums">{plural(selected.size, "token")} selected</span>
          <Button size="sm" variant="ghost" busy={test.isPending} onClick={() => test.mutate([...selected])} icon={<FlaskConical className="h-3.5 w-3.5" />}>
            Test
          </Button>
          <Button size="sm" variant="danger" onClick={() => setDoomed(selectedTokens)} icon={<Trash2 className="h-3.5 w-3.5" />}>
            Remove
          </Button>
          <Tooltip label="Clear selection">
            <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={() => setSelected(new Set())} icon={<X className="h-4 w-4" />} />
          </Tooltip>
        </div>
      </div>

      <RemovalDialog
        tokens={doomed}
        open={doomed.length > 0}
        onClose={() => setDoomed([])}
        beforeInvalidate={exitRows}
        onRemoved={(s) => setSelected((prev) => new Set([...prev].filter((id) => !s.removed.includes(id))))}
      />
    </div>
  );
}

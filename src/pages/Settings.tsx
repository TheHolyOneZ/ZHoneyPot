import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { applyTheme } from "@/App";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { PageHeader, Skeleton } from "@/components/ui/Page";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { keys, useSettings, useTokens } from "@/hooks/queries";
import { RemovalDialog } from "@/components/RemovalDialog";
import { SettingsAPI } from "@/ipc/settings";
import { clock, plural } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { AppSettings, Theme } from "@/lib/types";

function Group({ title, note, children, danger }: { title: string; note?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section className="grid grid-cols-[220px_minmax(0,1fr)] gap-10 border-t border-line py-7 first:border-t-0 first:pt-0">
      <div>
        <h2 className={cn("heading text-[22px]", danger && "text-sting-text")}>{title}</h2>
        {note && <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{note}</p>}
      </div>
      <div className="min-w-0 divide-y divide-line">{children}</div>
    </section>
  );
}

export function Settings() {
  const qc = useQueryClient();
  const { data: settings, isLoading } = useSettings();

  const save = useMutation({
    mutationFn: SettingsAPI.set,
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: keys.settings });
      const prev = qc.getQueryData<AppSettings>(keys.settings);
      qc.setQueryData(keys.settings, next);
      return { prev };
    },
    onError: (e: Error, _next, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(keys.settings, ctx.prev);
        applyTheme(ctx.prev.theme);
      }
      toast.error("Setting not saved", { description: e.message });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.settings }),
  });

  if (isLoading || !settings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const set = (patch: (s: AppSettings) => AppSettings) => save.mutate(patch(settings));

  return (
    <div>
      <PageHeader title="Settings" lede="Changes save as you make them." />

      <Group title="Notifications" note="How you hear about an alert when you aren't looking at this window.">
        <Switch
          label="Desktop notifications"
          description="A system notification for every alert. Critical tokens use urgent notifications."
          checked={settings.notifications.desktop_enabled}
          onChange={(v) => set((s) => ({ ...s, notifications: { ...s.notifications, desktop_enabled: v } }))}
        />
        <Switch
          label="Unreviewed count in the tray"
          description="The tray icon's tooltip shows how many alerts still need a look."
          checked={settings.notifications.tray_enabled}
          onChange={(v) => set((s) => ({ ...s, notifications: { ...s.notifications, tray_enabled: v } }))}
        />
        <WebhookField
          value={settings.notifications.webhook_url ?? ""}
          onSave={(url) => set((s) => ({ ...s, notifications: { ...s.notifications, webhook_url: url || null } }))}
        />
      </Group>

      <Group title="Background" note="Tokens are only watched while ZHoneyPot is running.">
        <Switch
          label="Start when you log in"
          checked={settings.daemon.autostart}
          onChange={(v) => set((s) => ({ ...s, daemon: { ...s.daemon, autostart: v } }))}
        />
        <Switch
          label="Keep watching after closing the window"
          description="Closing hides ZHoneyPot to the tray. Quit from the tray menu to stop it."
          checked={settings.daemon.close_to_tray}
          onChange={(v) => set((s) => ({ ...s, daemon: { ...s.daemon, close_to_tray: v } }))}
        />
        <Switch
          label="Start hidden"
          description="Open straight to the tray when launched at login."
          checked={settings.daemon.start_minimized}
          onChange={(v) => set((s) => ({ ...s, daemon: { ...s.daemon, start_minimized: v } }))}
        />
      </Group>

      <Group title="Appearance">
        <div className="flex items-center justify-between gap-6 py-3">
          <span className="text-ui font-medium">Theme</span>
          <Segmented<Theme>
            label="Theme"
            value={settings.theme}
            onChange={(theme) => {
              applyTheme(theme);
              set((s) => ({ ...s, theme }));
            }}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>
      </Group>

      <Group
        title="Privacy"
        note="ZHoneyPot sends nothing anywhere unless you add a webhook. No telemetry, no update checks, no crash reports."
      >
        <Switch
          label="Keep a network log"
          description="Record every outgoing request: when, to which host, and whether it worked. The full webhook address is never stored."
          checked={settings.network_audit_enabled}
          onChange={(v) => set((s) => ({ ...s, network_audit_enabled: v }))}
        />
        <AuditLog />
      </Group>

      <ResetGroup />
    </div>
  );
}

function WebhookField({ value, onSave }: { value: string; onSave: (url: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const qc = useQueryClient();

  useEffect(() => setDraft(value), [value]);

  const test = useMutation({
    mutationFn: () => SettingsAPI.testWebhook(draft),
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["network-audit"] });
    },
    onError: (e: Error) => setResult({ ok: false, detail: e.message }),
  });

  const commit = () => {
    const next = draft.trim();
    if (next !== value) onSave(next);
  };

  return (
    <div className="space-y-2 py-4">
      <label htmlFor="webhook" className="block text-ui font-medium">
        Webhook
      </label>
      <p className="text-[12.5px] text-ink-2">
        Alerts are POSTed here as JSON. Discord and Slack webhook addresses get a formatted message instead.
      </p>
      <div className="flex gap-2">
        <input
          id="webhook"
          type="url"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setResult(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur(), commit())}
          placeholder="https://discord.com/api/webhooks/…"
          spellCheck={false}
          className="field font-mono text-[12px]"
        />
        <Button
          variant="secondary"
          busy={test.isPending}
          disabled={!draft.trim()}
          onClick={() => test.mutate()}
          icon={<Send className="h-3.5 w-3.5" strokeWidth={2} />}
        >
          Send test
        </Button>
      </div>
      {result && (
        <p className={cn("text-[12.5px]", result.ok ? "text-circuit-text" : "text-sting-text")}>
          {result.ok ? `Delivered (${result.detail}).` : `Not delivered: ${result.detail}`}
        </p>
      )}
    </div>
  );
}

function AuditLog() {
  const { data: entries = [] } = useQuery({ queryKey: ["network-audit"], queryFn: () => SettingsAPI.audit(20) });
  if (entries.length === 0) {
    return <p className="py-4 text-[12.5px] text-ink-3">No outgoing requests recorded.</p>;
  }
  return (
    <div className="py-4">
      <table className="hairline-table w-full text-ui">
        <thead>
          <tr className="border-b border-line">
            <th className="py-1.5">When</th>
            <th className="py-1.5">Host</th>
            <th className="py-1.5">Why</th>
            <th className="py-1.5 text-right">Result</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} className="border-b border-line last:border-0">
              <td className="py-1.5 text-[12.5px] tabular-nums text-ink-2">{clock(e.at)}</td>
              <td className="py-1.5 font-mono text-[11.5px]">{e.destination}</td>
              <td className="py-1.5 text-[12.5px] text-ink-2">{e.purpose}</td>
              <td className={cn("py-1.5 text-right text-[12.5px]", e.success ? "text-circuit-text" : "text-sting-text")}>
                {e.success ? `sent ${e.bytes_sent} B` : "failed"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResetGroup() {
  const qc = useQueryClient();
  const { data: tokens = [] } = useTokens();
  const [removing, setRemoving] = useState(false);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const reset = useMutation({
    mutationFn: SettingsAPI.reset,
    onSuccess: () => {
      setOpen(false);
      setTyped("");
      qc.invalidateQueries();
      toast.success("ZHoneyPot was reset", { description: "All tokens, alerts and settings are gone." });
    },
    onError: (e: Error) => toast.error("Reset failed", { description: e.message }),
  });

  return (
    <Group title="Start over" danger note="Take back everything ZHoneyPot placed on this machine.">
      <div className="flex items-center justify-between gap-6 py-3">
        <div className="min-w-0">
          <p className="text-ui font-medium">Remove all tokens</p>
          <p className="text-[12.5px] text-ink-2">
            {tokens.length === 0
              ? "Nothing is deployed right now."
              : `Deletes ${plural(tokens.length, "decoy", "decoys")} and the empty folders ZHoneyPot made for them. Settings and rules stay.`}
          </p>
        </div>
        <Button variant="secondary" disabled={tokens.length === 0} onClick={() => setRemoving(true)}>
          Remove all…
        </Button>
      </div>
      <RemovalDialog tokens={tokens} open={removing} onClose={() => setRemoving(false)} />
      <div className="flex items-center justify-between gap-6 py-3">
        <div className="min-w-0">
          <p className="text-ui font-medium">Reset ZHoneyPot</p>
          <p className="text-[12.5px] text-ink-2">Removes every token, then wipes all alerts, rules and settings. There is no undo.</p>
        </div>
        <Button variant="quiet-danger" className="border border-sting/40" onClick={() => setOpen(true)}>
          Reset ZHoneyPot…
        </Button>
      </div>
      <Dialog
        open={open}
        onClose={() => !reset.isPending && setOpen(false)}
        tone="danger"
        title="Reset everything?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={reset.isPending}>
              Cancel
            </Button>
            <Button variant="danger" disabled={typed.trim().toLowerCase() !== "reset"} busy={reset.isPending} onClick={() => reset.mutate()}>
              Reset ZHoneyPot
            </Button>
          </>
        }
      >
        <p>
          Every decoy file and repository ZHoneyPot created is deleted from disk, and every alert, auto-response rule and setting is
          wiped. Type <strong className="text-ink">reset</strong> to confirm.
        </p>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="field mt-3"
          data-autofocus
          aria-label="Type reset to confirm"
          autoComplete="off"
        />
      </Dialog>
    </Group>
  );
}

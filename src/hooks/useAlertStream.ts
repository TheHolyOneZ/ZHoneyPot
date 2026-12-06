import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ALERT_NEW } from "@/ipc/events";
import { TokensAPI } from "@/ipc/tokens";
import { alertSentence, targetLabel, tildify } from "@/lib/format";
import type { Alert, Token } from "@/lib/types";
import { keys } from "./queries";

type Listener = (alert: Alert) => void;
const listeners = new Set<Listener>();

export function onAlert(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useAlertStream() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<Alert>(ALERT_NEW, async ({ payload: alert }) => {
      qc.invalidateQueries({ queryKey: keys.alertsAll });
      qc.invalidateQueries({ queryKey: keys.counts });
      qc.invalidateQueries({ queryKey: keys.tokens });
      qc.invalidateQueries({ queryKey: keys.chain });
      listeners.forEach((fn) => fn(alert));

      const cached = qc.getQueryData<Token[]>(keys.tokens)?.find((t) => t.id === alert.token_id);
      const token = cached ?? (await TokensAPI.get(alert.token_id).catch(() => null));
      const name = targetLabel(alert, token);
      const line = alertSentence(alert, name);
      const open = { label: "Open", onClick: () => navigate({ to: "/alerts/$id", params: { id: alert.id } }) };

      if (alert.is_test) {
        toast(line, { description: "Test alert. Nothing actually touched the file.", action: open });
      } else if (alert.severity === "critical") {
        toast.error(line, { description: token ? tildify(token.path) : undefined, action: open, duration: 12_000 });
      } else {
        toast.warning(line, { description: token ? tildify(token.path) : undefined, action: open, duration: 8000 });
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [qc, navigate]);
}

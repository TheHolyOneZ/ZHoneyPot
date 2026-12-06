import { useQuery } from "@tanstack/react-query";
import { AlertsAPI } from "@/ipc/alerts";
import { DaemonAPI } from "@/ipc/daemon";
import { SettingsAPI } from "@/ipc/settings";
import { TokensAPI } from "@/ipc/tokens";
import type { Token } from "@/lib/types";

export const keys = {
  tokens: ["tokens"] as const,
  alerts: (limit: number) => ["alerts", limit] as const,
  alertsAll: ["alerts"] as const,
  alert: (id: string) => ["alert", id] as const,
  counts: ["alert-counts"] as const,
  chain: ["chain-verify"] as const,
  daemon: ["daemon-status"] as const,
  settings: ["settings"] as const,
};

export function useTokens() {
  return useQuery({ queryKey: keys.tokens, queryFn: TokensAPI.list });
}

export function useTokenMap() {
  const q = useTokens();
  const map = new Map<string, Token>((q.data ?? []).map((t) => [t.id, t]));
  return { ...q, map };
}

export function useAlerts(limit = 200) {
  return useQuery({ queryKey: keys.alerts(limit), queryFn: () => AlertsAPI.list(limit) });
}

export function useAlertCounts() {
  return useQuery({ queryKey: keys.counts, queryFn: AlertsAPI.counts, refetchInterval: 30_000 });
}

export function useChain() {
  return useQuery({ queryKey: keys.chain, queryFn: AlertsAPI.verifyChain, refetchInterval: 120_000 });
}

export function useDaemonStatus() {
  return useQuery({ queryKey: keys.daemon, queryFn: DaemonAPI.status, refetchInterval: 4000 });
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: SettingsAPI.get });
}

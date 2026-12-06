import { homeDir } from "@tauri-apps/api/path";
import { format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns";
import { tokenName } from "./tokenKinds";
import type { Alert, EventKind, ProcessInfo, Token } from "./types";

let HOME = "";

export async function initHomeDir() {
  try {
    HOME = (await homeDir()).replace(/\/+$/, "");
  } catch {
    HOME = "";
  }
}

export function tildify(path: string): string {
  if (HOME && (path === HOME || path.startsWith(HOME + "/"))) return "~" + path.slice(HOME.length);
  return path;
}

export function ago(iso: string | null | undefined): string {
  if (!iso) return "never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  if (Date.now() - d.getTime() < 45_000) return "just now";
  return `${formatDistanceToNowStrict(d)} ago`;
}

export function clock(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return format(d, "HH:mm:ss");
  if (isYesterday(d)) return `Yesterday ${format(d, "HH:mm")}`;
  return format(d, "d MMM, HH:mm");
}

export function stamp(iso: string): string {
  return format(new Date(iso), "EEE d MMM yyyy, HH:mm:ss");
}

export function uptime(secs: number): string {
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export const EVENT_VERB: Record<EventKind, string> = {
  read: "read",
  write: "modified",
  rename: "moved",
  delete: "deleted",
  attr: "changed permissions on",
  test: "test-fired",
};

export const EVENT_LABEL: Record<EventKind, string> = {
  read: "Read",
  write: "Write",
  rename: "Rename",
  delete: "Delete",
  attr: "Permissions",
  test: "Test",
};

const KNOWN_BENIGN: [RegExp, string][] = [
  [/tracker-miner|tracker-extract|localsearch/, "GNOME file indexer"],
  [/baloo/, "KDE Baloo indexer"],
  [/\bnautilus\b/, "Nautilus file manager"],
  [/\bdolphin\b/, "Dolphin file manager"],
  [/\bthunar\b/, "Thunar file manager"],
  [/\bnemo\b/, "Nemo file manager"],
  [/\bzhoneypot\b/, "ZHoneyPot itself"],
];

export interface ProcessVerdict {
  name: string;
  benign: string | null;
}

export function processName(p: ProcessInfo | null | undefined): string | null {
  if (!p) return null;
  const source = p.exe ?? p.cmdline;
  if (!source) return null;
  const first = source.split(/\s+/)[0];
  return first.split("/").pop() || first;
}

export function judgeProcess(p: ProcessInfo | null | undefined): ProcessVerdict | null {
  const name = processName(p);
  if (!p || !name) return null;
  const haystack = `${p.exe ?? ""} ${p.cmdline ?? ""}`;
  const hit = KNOWN_BENIGN.find(([re]) => re.test(haystack));
  return { name, benign: hit ? hit[1] : null };
}

export function targetLabel(alert: Alert, token?: Token | null): string {
  if (!token) return "a deleted token";
  const name = tokenName(token);
  const raw = (alert.raw_event as { path?: unknown } | null)?.path;
  if (typeof raw === "string" && raw.startsWith(token.path + "/")) return `${raw.slice(token.path.length + 1)} in ${name}`;
  return name;
}

export function alertParts(alert: Alert, tokenLabel: string): { actor: string | null; rest: string } {
  if (alert.is_test) return { actor: null, rest: `Test alert on ${tokenLabel}` };
  const actor = processName(alert.process_info);
  const verb = EVENT_VERB[alert.event_kind];
  return actor ? { actor, rest: `${verb} ${tokenLabel}` } : { actor: null, rest: `An unknown process ${verb} ${tokenLabel}` };
}

export function alertSentence(alert: Alert, tokenLabel: string): string {
  const { actor, rest } = alertParts(alert, tokenLabel);
  return actor ? `${actor} ${rest}` : rest;
}

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { alertSentence, stamp, targetLabel } from "./format";
import { scopeOf } from "./net";
import { tokenName } from "./tokenKinds";
import type { Alert, Token } from "./types";

export function alertMarkdown(alert: Alert, token?: Token | null): string {
  const p = alert.process_info;
  const name = token ? tokenName(token) : alert.token_id;
  const lines: string[] = [
    `# ${alertSentence(alert, targetLabel(alert, token))}`,
    "",
    `| | |`,
    `|---|---|`,
    `| When | ${stamp(alert.triggered_at)} (${alert.triggered_at}) |`,
    `| Event | ${alert.event_kind} |`,
    `| Severity | ${alert.severity}${alert.is_test ? " (test)" : ""} |`,
    `| Token | ${name} |`,
    `| Path | \`${token?.path ?? "unknown"}\` |`,
    `| Reviewed | ${alert.acknowledged ? alert.ack_at ?? "yes" : "no"} |`,
    `| Alert ID | \`${alert.id}\` |`,
  ];
  if (alert.note) lines.push("", "## Note", "", alert.note);
  lines.push("", "## Process", "");
  if (p) {
    lines.push(
      `- PID: ${p.pid ?? "?"} (parent ${p.ppid ?? "?"})`,
      `- User: ${p.username ?? "?"}${p.uid != null ? ` (uid ${p.uid})` : ""}`,
      `- Executable: \`${p.exe ?? "?"}\``,
      `- SHA-256: \`${p.exe_sha256 ?? "?"}\``,
      `- Command: \`${p.cmdline ?? "?"}\``,
      `- Working directory: \`${p.cwd ?? "?"}\``,
    );
    if (p.parent_chain.length) lines.push(`- Parent chain: ${[...p.parent_chain].reverse().join(" > ")}`);
  } else {
    lines.push("Not captured. The process exited before /proc could be read.");
  }
  const conns = alert.network_info.filter((c) => c.state === "ESTABLISHED");
  if (conns.length) {
    lines.push("", "## Established connections (system-wide)", "", "| Proto | Local | Remote | Scope |", "|---|---|---|---|");
    for (const c of conns) lines.push(`| ${c.protocol} | ${c.local_addr} | ${c.remote_addr} | ${scopeOf(c.remote_addr)} |`);
  }
  if (alert.raw_event != null) {
    lines.push("", "## Raw event", "", "```json", JSON.stringify(alert.raw_event, null, 2), "```");
  }
  lines.push("", `Exported from ZHoneyPot on ${new Date().toISOString()}.`, "");
  return lines.join("\n");
}

export async function exportAlert(alert: Alert, token: Token | null | undefined, format: "md" | "json") {
  const base = `zhoneypot-alert-${alert.triggered_at.slice(0, 10)}-${alert.id.slice(-8)}`;
  const path = await save({
    title: "Export alert",
    defaultPath: `${base}.${format}`,
    filters: format === "md" ? [{ name: "Markdown", extensions: ["md"] }] : [{ name: "JSON", extensions: ["json"] }],
  });
  if (!path) return null;
  const body = format === "md" ? alertMarkdown(alert, token) : JSON.stringify({ alert, token: token ?? null }, null, 2);
  await writeTextFile(path, body);
  return path;
}

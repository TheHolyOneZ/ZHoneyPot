import { invoke as tauriInvoke } from "@tauri-apps/api/core";

export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppError";
  }
}

function describe(e: unknown): string {
  const raw = typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e);
  if (/state not managed/i.test(raw)) return "ZHoneyPot is still starting. Try again in a moment.";
  return raw.replace(/^Database error: /, "");
}

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await tauriInvoke<T>(cmd, args);
  } catch (e) {
    throw new AppError(describe(e));
  }
}

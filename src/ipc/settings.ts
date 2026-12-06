import type { AppSettings, NetworkAuditEntry, WebhookTestResult } from "@/lib/types";
import { invoke } from "./client";

export const SettingsAPI = {
  get: () => invoke<AppSettings>("settings_get"),
  set: (settings: AppSettings) => invoke<void>("settings_set", { settings }),
  reset: () => invoke<void>("app_reset"),
  testWebhook: (url: string) => invoke<WebhookTestResult>("notifications_test_webhook", { url }),
  audit: (limit = 50) => invoke<NetworkAuditEntry[]>("network_audit_list", { limit }),
};

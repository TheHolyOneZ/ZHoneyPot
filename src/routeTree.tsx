import { createRootRoute, createRoute } from "@tanstack/react-router";
import { AppShell } from "./components/layout/AppShell";
import { Overview } from "./pages/Overview";
import { TokenCreator } from "./pages/TokenCreator";
import { ActiveTokens } from "./pages/ActiveTokens";
import { AlertInbox } from "./pages/AlertInbox";
import { AlertDetail } from "./pages/AlertDetail";
import { Settings } from "./pages/Settings";
import { Autonomous } from "./pages/Autonomous";
import { Guide } from "./pages/Guide";
import { SelfTest } from "./pages/SelfTest";
import { About } from "./pages/About";
import { NotFound } from "./pages/NotFound";
import type { TokenKind } from "./lib/types";
import { TOKEN_KINDS } from "./lib/tokenKinds";

const KINDS = new Set<string>(TOKEN_KINDS.map((k) => k.kind));

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFound });

const route = <P extends string>(path: P, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

export const tokensRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tokens",
  component: ActiveTokens,
  validateSearch: (s: Record<string, unknown>): { focus?: string } =>
    typeof s.focus === "string" ? { focus: s.focus } : {},
});

export const createTokenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/create",
  component: TokenCreator,
  validateSearch: (s: Record<string, unknown>): { kind?: TokenKind; path?: string } => ({
    ...(typeof s.kind === "string" && KINDS.has(s.kind) ? { kind: s.kind as TokenKind } : {}),
    ...(typeof s.path === "string" ? { path: s.path } : {}),
  }),
});

export const alertsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/alerts",
  component: AlertInbox,
  validateSearch: (s: Record<string, unknown>): { view?: "all" | "tests" } =>
    s.view === "all" || s.view === "tests" ? { view: s.view } : {},
});

export const alertDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/alerts/$id",
  component: AlertDetail,
});

export const routeTree = rootRoute.addChildren([
  route("/", Overview),
  createTokenRoute,
  tokensRoute,
  alertsRoute,
  alertDetailRoute,
  route("/settings", Settings),
  route("/autonomous", Autonomous),
  route("/guide", Guide),
  route("/selftest", SelfTest),
  route("/about", About),
]);

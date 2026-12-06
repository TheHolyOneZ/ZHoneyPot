import { useLayoutEffect, useRef } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  BookOpen,
  Bot,
  FlaskConical,
  Info,
  LayoutGrid,
  Plus,
  Settings2,
  Waypoints,
} from "lucide-react";
import { useAlertCounts, useTokens } from "@/hooks/queries";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";

type Item = { to: string; label: string; icon: typeof Bell; badge?: "alerts" | "tokens" };

const MAIN: Item[] = [
  { to: "/", label: "Overview", icon: LayoutGrid },
  { to: "/alerts", label: "Alerts", icon: Bell, badge: "alerts" },
  { to: "/tokens", label: "Tokens", icon: Waypoints, badge: "tokens" },
  { to: "/create", label: "New token", icon: Plus },
  { to: "/autonomous", label: "Autonomous", icon: Bot },
];

const UTIL: Item[] = [
  { to: "/selftest", label: "Self-test", icon: FlaskConical },
  { to: "/guide", label: "Guide", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings2 },
  { to: "/about", label: "About", icon: Info },
];

function isActive(to: string, pathname: string) {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
}

function UnreviewedBadge({ count }: { count: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(count);

  useGSAP(
    () => {
      if (!ref.current) return;
      if (count > prev.current) {
        gsap.fromTo(ref.current, { scale: 1.6 }, { scale: 1, duration: 0.7, ease: "elastic.out(1.1, 0.4)" });
      }
      prev.current = count;
    },
    { dependencies: [count] },
  );

  if (count === 0) return null;
  return (
    <span
      ref={ref}
      className="ml-auto inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sting px-1.5 text-[11px] font-bold tabular-nums text-white"
      aria-label={`${count} unreviewed`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function Sidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: counts } = useAlertCounts();
  const { data: tokens } = useTokens();
  const nav = useRef<HTMLElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  const place = useRef<(animate: boolean) => void>(() => {});
  place.current = (animate: boolean) => {
    const el = nav.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (!bar.current || !nav.current) return;
    if (!el) {
      gsap.to(bar.current, { autoAlpha: 0, duration: 0.15 });
      return;
    }
    const y = el.getBoundingClientRect().top - nav.current.getBoundingClientRect().top;
    const height = el.offsetHeight;
    if (animate) {
      gsap.to(bar.current, { y, height, autoAlpha: 1, duration: 0.42, ease: "settle", overwrite: "auto" });
    } else {
      gsap.set(bar.current, { y, height, autoAlpha: 1 });
    }
  };

  useLayoutEffect(() => {
    place.current(!first.current);
    first.current = false;
  }, [pathname]);

  useLayoutEffect(() => {
    if (!nav.current) return;
    const ro = new ResizeObserver(() => place.current(false));
    ro.observe(nav.current);
    return () => ro.disconnect();
  }, []);

  const render = (item: Item) => {
    const active = isActive(item.to, pathname);
    const Icon = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        data-active={active}
        className={cn(
          "group relative z-10 flex h-9 items-center gap-3 rounded-md pl-3 pr-2.5 text-ui font-medium transition-colors duration-150",
          active ? "text-ink" : "text-ink-2 hover:bg-raised/60 hover:text-ink",
        )}
      >
        <Icon
          className={cn("h-[17px] w-[17px] shrink-0 transition-colors", active ? "text-honey-text" : "text-ink-3 group-hover:text-ink-2")}
          strokeWidth={1.75}
        />
        <span>{item.label}</span>
        {item.badge === "alerts" && <UnreviewedBadge count={counts?.unreviewed ?? 0} />}
        {item.badge === "tokens" && tokens && tokens.length > 0 && (
          <span className="ml-auto text-[12px] tabular-nums text-ink-3">{tokens.length}</span>
        )}
      </Link>
    );
  };

  return (
    <aside className="chrome flex h-full w-[216px] shrink-0 flex-col border-r border-line bg-sunken px-2.5 pb-3 pt-3">
      <nav ref={nav} className="relative flex flex-1 flex-col" aria-label="Main">
        <span
          ref={bar}
          aria-hidden
          className="invisible absolute left-0 right-0 top-0 rounded-md bg-raised before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-honey"
        />
        <div className="flex flex-col gap-0.5">{MAIN.map(render)}</div>
        <div className="mt-auto flex flex-col gap-0.5 border-t border-line pt-3">{UTIL.map(render)}</div>
      </nav>
      <p className="mt-3 px-3 text-[11.5px] text-ink-3">v{__APP_VERSION__} beta</p>
    </aside>
  );
}

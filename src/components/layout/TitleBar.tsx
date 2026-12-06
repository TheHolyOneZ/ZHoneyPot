import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useRouterState } from "@tanstack/react-router";
import { useDaemonStatus, useTokens } from "@/hooks/queries";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";
import { Tooltip } from "@/components/ui/Tooltip";

const TITLES: [RegExp, string][] = [
  [/^\/$/, "Overview"],
  [/^\/alerts\/.+/, "Alert"],
  [/^\/alerts/, "Alerts"],
  [/^\/tokens/, "Tokens"],
  [/^\/create/, "New token"],
  [/^\/autonomous/, "Autonomous"],
  [/^\/selftest/, "Self-test"],
  [/^\/guide/, "Guide"],
  [/^\/settings/, "Settings"],
  [/^\/about/, "About"],
];

export function useMaximized() {
  const [max, setMax] = useState(false);
  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let disposed = false;
    const sync = () => win.isMaximized().then(setMax).catch(() => {});
    sync();
    win
      .onResized(sync)
      .then((fn) => (disposed ? fn() : (unlisten = fn)))
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  return max;
}

function WatchStatus() {
  const { data: status, isError } = useDaemonStatus();
  const { data: tokens = [] } = useTokens();
  const dot = useRef<HTMLSpanElement>(null);
  const expected = tokens.filter((t) => t.status !== "disabled").length;

  let tone: "ok" | "warn" | "bad" | "idle" = "idle";
  let text = "Starting";
  if (isError) {
    tone = "bad";
    text = "Backend unreachable";
  } else if (status && !status.running) {
    tone = "idle";
    text = "Starting watcher";
  } else if (status) {
    if (expected === 0) {
      tone = "idle";
      text = "Nothing deployed";
    } else if (status.watcher_count >= expected) {
      tone = "ok";
      text = `Watching ${expected} ${expected === 1 ? "token" : "tokens"}`;
    } else {
      tone = "warn";
      text = `Watching ${status.watcher_count} of ${expected}`;
    }
  }

  useGSAP(
    () => {
      if (!dot.current || tone === "idle") return;
      gsap.fromTo(dot.current, { scale: 2.4, opacity: 0.2 }, { scale: 1, opacity: 1, duration: 0.6, ease: "settle" });
    },
    { dependencies: [tone, text] },
  );

  return (
    <div className="pointer-events-none flex items-center gap-2 pr-3 text-[12px] text-ink-2">
      <span
        ref={dot}
        className={cn(
          "h-[7px] w-[7px] rounded-full",
          tone === "ok" && "bg-circuit",
          tone === "warn" && "bg-honey",
          tone === "bad" && "bg-sting",
          tone === "idle" && "bg-ink-3",
        )}
      />
      <span className="tabular-nums">{text}</span>
    </div>
  );
}

function WinButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip label={label} side="bottom" align={danger ? "end" : "center"} delay={600}>
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex h-[38px] w-[46px] items-center justify-center text-ink-2 transition-colors duration-100",
        danger ? "hover:bg-sting hover:text-white" : "hover:bg-raised hover:text-ink",
      )}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden>
        {children}
      </svg>
    </button>
    </Tooltip>
  );
}

export function TitleBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const title = TITLES.find(([re]) => re.test(pathname))?.[1] ?? "";
  const maximized = useMaximized();
  const win = getCurrentWindow();

  return (
    <header data-tauri-drag-region className="chrome relative z-30 flex h-[38px] shrink-0 items-stretch border-b border-line bg-sunken">
      <div className="pointer-events-none flex w-[216px] shrink-0 items-center gap-2.5 pl-3.5">
        <img src="/logo.png" alt="" className="h-[18px] w-[18px]" draggable={false} />
        <span className="heading text-[17px] tracking-[0.02em]">ZHoneyPot</span>
      </div>
      <div className="pointer-events-none flex flex-1 items-center text-[12.5px] text-ink-2">
        <span key={title} className="font-medium text-ink">{title}</span>
      </div>
      <WatchStatus />
      <div className="flex items-stretch">
        <WinButton label="Minimize" onClick={() => win.minimize()}>
          <path d="M1 5.5h8" />
        </WinButton>
        <WinButton label={maximized ? "Restore" : "Maximize"} onClick={() => win.toggleMaximize()}>
          {maximized ? (
            <>
              <rect x="1" y="3" width="6" height="6" />
              <path d="M3 3V1h6v6H7" />
            </>
          ) : (
            <rect x="1" y="1" width="8" height="8" />
          )}
        </WinButton>
        <WinButton label="Close" danger onClick={() => win.close()}>
          <path d="M1 1l8 8M9 1L1 9" />
        </WinButton>
      </div>
    </header>
  );
}

import { useRef } from "react";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { TitleBar, useMaximized } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { ContextMenu } from "@/components/ContextMenu";
import { useAlertStream } from "@/hooks/useAlertStream";
import { gsap, useGSAP } from "@/lib/motion";
import { cn } from "@/lib/cn";

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const scroller = useRef<HTMLElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const maximized = useMaximized();
  useAlertStream();

  useGSAP(
    () => {
      scroller.current?.scrollTo({ top: 0 });
      if (!page.current) return;
      gsap.fromTo(
        page.current,
        { autoAlpha: 0, y: 8 },
        { autoAlpha: 1, y: 0, duration: 0.3, ease: "settle", clearProps: "transform" },
      );
    },
    { dependencies: [pathname] },
  );

  return (
    <div className={cn("flex h-full flex-col overflow-hidden bg-ground", !maximized && "outline outline-1 -outline-offset-1 outline-line-strong")}>
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
          <div ref={page} className="mx-auto w-full max-w-[1120px] px-8 pb-16 pt-7">
            <Outlet />
          </div>
        </main>
      </div>
      <ContextMenu />
      <Toaster
        position="bottom-right"
        offset={20}
        gap={8}
        toastOptions={{
          classNames: {
            toast:
              "!rounded-md !border !border-line !bg-surface !text-ink !shadow-pop !font-sans !text-ui !items-start !gap-3",
            title: "!font-semibold !text-ink",
            description: "!text-ink-2 !font-mono !text-[11.5px] !break-all",
            actionButton: "!bg-honey !text-honey-ink !font-semibold !rounded-sm",
            error: "!border-l-[3px] !border-l-sting",
            warning: "!border-l-[3px] !border-l-honey",
            success: "!border-l-[3px] !border-l-circuit",
          },
        }}
      />
    </div>
  );
}

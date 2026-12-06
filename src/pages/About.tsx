import { useRef } from "react";
import type { ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { gsap, useGSAP } from "@/lib/motion";

const open = (url: string) => openUrl(url).catch((e) => toast.error("Couldn't open the link", { description: String(e) }));

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => open(href)}
      className="group inline-flex items-center gap-1.5 font-medium text-honey-text hover:underline"
    >
      {children}
      <ExternalLink className="h-3.5 w-3.5 opacity-60 transition-opacity group-hover:opacity-100" strokeWidth={2} />
    </button>
  );
}

const STACK: [string, string][] = [
  ["Tauri 2", "Native window and system tray without bundling a browser"],
  ["Rust and tokio", "The watcher, forensics, alert pipeline and autonomous jobs"],
  ["notify (inotify)", "Kernel file events with a 300 ms debounce"],
  ["SQLite via sqlx", "Tokens, alerts and settings in WAL mode"],
  ["BLAKE3", "The tamper-evident alert chain"],
  ["procfs", "Process and network snapshots at alert time"],
  ["git2, ssh-key, ed25519-dalek", "Real repositories and keys for the decoys"],
  ["React 19 and TanStack", "Interface, routing and data fetching"],
  ["GSAP", "Motion: the tripwire, list reflow, and drawn lineage"],
  ["Big Shoulders, Hanken Grotesk, Martian Mono", "Typefaces, bundled so nothing is fetched online"],
];

export function About() {
  const mark = useRef<HTMLImageElement>(null);

  useGSAP(() => {
    if (!mark.current) return;
    gsap.from(mark.current, { rotation: -8, scale: 0.85, autoAlpha: 0, duration: 0.9, ease: "elastic.out(1, 0.55)" });
  });

  return (
    <div className="max-w-[760px] space-y-14">
      <header className="flex items-center gap-7">
        <img ref={mark} src="/logo.png" alt="" className="h-28 w-28 shrink-0" draggable={false} />
        <div>
          <h1 className="display text-[64px] font-[800]">ZHoneyPot</h1>
          <p className="mt-2 text-ui text-ink-2">
            Version {__APP_VERSION__}, public beta. Free software under the GNU GPL v3.
          </p>
        </div>
      </header>

      <section className="space-y-4">
        <p className="max-w-[64ch] text-[16px] leading-[1.7] text-ink">
          A local honeypot for your own computer. It plants fake credentials where an intruder would look and tells you, with forensic
          detail, the moment anything opens one.
        </p>
        <p className="max-w-[64ch] text-[14.5px] leading-[1.7] text-ink-2">
          Hosted canary services need an account and see every alert you get. ZHoneyPot runs entirely on this machine, works offline and
          sends nothing anywhere unless you configure a webhook. For a tool that guards your machine, being able to read every line of
          what it does matters, which is why it&rsquo;s GPL.
        </p>
      </section>

      <section className="grid grid-cols-[180px_minmax(0,1fr)] gap-8 border-t border-line pt-8">
        <h2 className="heading text-[22px]">Made by</h2>
        <div className="space-y-2 text-ui">
          <p className="text-[15px] font-semibold">TheHolyOneZ</p>
          <p className="text-ink-2">Security tooling and systems programming.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2">
            <Ext href="https://github.com/TheHolyOneZ">GitHub</Ext>
            <Ext href="https://zsync.eu">zsync.eu</Ext>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-[180px_minmax(0,1fr)] gap-8 border-t border-line pt-8">
        <h2 className="heading text-[22px]">Project</h2>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-ui">
          <Ext href="https://github.com/TheHolyOneZ/ZHoneyPot">Source code</Ext>
          <Ext href="https://github.com/TheHolyOneZ/ZHoneyPot/issues">Report a problem</Ext>
          <Ext href="https://zsync.eu/zhoneypot">Downloads</Ext>
          <Ext href="https://www.gnu.org/licenses/gpl-3.0.html">GPL v3 licence</Ext>
        </div>
      </section>

      <section className="grid grid-cols-[180px_minmax(0,1fr)] gap-8 border-t border-line pt-8">
        <h2 className="heading text-[22px]">Built with</h2>
        <dl className="divide-y divide-line">
          {STACK.map(([name, what]) => (
            <div key={name} className="grid grid-cols-[220px_minmax(0,1fr)] gap-4 py-2 text-ui">
              <dt className="font-medium">{name}</dt>
              <dd className="text-ink-2">{what}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

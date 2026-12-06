import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Callout, PageHeader } from "@/components/ui/Page";
import { gsap } from "@/lib/motion";
import { TOKEN_KINDS } from "@/lib/tokenKinds";
import { cn } from "@/lib/cn";

interface Chapter {
  id: string;
  title: string;
  body: ReactNode;
}

function P({ children }: { children: ReactNode }) {
  return <p className="max-w-[68ch] text-[14.5px] leading-[1.7] text-ink-2">{children}</p>;
}

function Term({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-6 border-b border-line py-3 last:border-0">
      <dt className="text-ui font-semibold text-ink">{name}</dt>
      <dd className="max-w-[60ch] text-ui leading-relaxed text-ink-2">{children}</dd>
    </div>
  );
}

function Cmd({ children }: { children: string }) {
  return <pre className="max-w-[68ch] overflow-x-auto rounded-md bg-sunken px-4 py-3 font-mono text-[12px] text-ink">{children}</pre>;
}

const CHAPTERS: Chapter[] = [
  {
    id: "idea",
    title: "The idea",
    body: (
      <>
        <P>
          ZHoneyPot writes convincing fake credentials into places an intruder would look: AWS keys, SSH keys, .env files, kubeconfigs,
          a password list. You never use these files. Nothing legitimate does either. So when something opens one, it is worth knowing
          about, and ZHoneyPot tells you within a second, along with which program did it.
        </P>
        <P>
          Everything runs on this machine. There is no account and no telemetry, and nothing leaves the computer unless you add a
          webhook yourself.
        </P>
      </>
    ),
  },
  {
    id: "tokens",
    title: "Token types",
    body: (
      <dl>
        {TOKEN_KINDS.map((k) => (
          <Term key={k.kind} name={k.label}>
            {k.description} {k.signal}
          </Term>
        ))}
      </dl>
    ),
  },
  {
    id: "first-day",
    title: "Your first day",
    body: (
      <>
        <P>
          Expect a few alerts right after deploying. Desktop search indexers such as GNOME&rsquo;s localsearch (tracker-miner) and KDE&rsquo;s
          Baloo read every new file, and file managers open files to draw thumbnails. ZHoneyPot recognises the common ones and labels
          those alerts <em>Probably GNOME file indexer</em> or similar.
        </P>
        <P>
          Review them, then exclude the folders that hold your tokens from indexing so they stay quiet. After that, every alert deserves
          your attention.
        </P>
      </>
    ),
  },
  {
    id: "reading-alerts",
    title: "Reading an alert",
    body: (
      <dl>
        <Term name="The headline">Which program did what to which token, for example &ldquo;python3 read AWS credentials&rdquo;.</Term>
        <Term name="Process">
          Captured from /proc when the alert fires: program path, full command line, PID, user, working directory and the SHA-256 of the
          executable. Look the hash up if the program is unfamiliar.
        </Term>
        <Term name="Lineage">
          The chain of parent processes. An indexer starts from your desktop session. A shell spawning python spawning curl does not.
        </Term>
        <Term name="Network">
          Every established connection on the machine at that moment, with connections to the internet highlighted. It is a
          system-wide snapshot, so compare it with what you expect to be running.
        </Term>
        <Term name="Not captured">
          Some programs open the file and exit before /proc can be read. Treat these as suspicious until you can explain them.
        </Term>
        <Term name="Event">
          Read, Write, Rename, Delete or Permissions. Test means someone pressed the Test button and nothing actually touched the file.
        </Term>
        <Term name="Repeats">
          The same kind of access to the same token within 30 seconds is folded into the first alert, so a scanner that opens a file a
          hundred times produces one alert, not a hundred.
        </Term>
        <Term name="Reviewing">
          Mark an alert reviewed once you have explained it, and add a note if it helps later. Reviewed alerts are never deleted.
        </Term>
      </dl>
    ),
  },
  {
    id: "chain",
    title: "The alert chain",
    body: (
      <>
        <P>
          Each alert is hashed with BLAKE3 together with the hash of the alert before it. Changing or removing any stored alert breaks
          every link after it, and the Alerts page says exactly where. An intruder who finds ZHoneyPot cannot quietly delete the alert
          that caught them.
        </P>
        <P>
          Removing a token deletes its alerts too. ZHoneyPot checks the chain first and, if it was intact, seals it again over the alerts
          that remain. If it was already broken, it stays broken so the evidence isn&rsquo;t lost.
        </P>
      </>
    ),
  },
  {
    id: "autonomous",
    title: "Autonomous features",
    body: (
      <dl>
        <Term name="Find gaps">
          Looks for tools you use and suggests decoys that fit. Suggestions only ever use free paths, so a real ~/.aws/credentials
          leads to a suggestion like credentials.bak instead.
        </Term>
        <Term name="Self-healing">
          Restores deleted tokens after a delay you choose and starts watching them again.
        </Term>
        <Term name="Auto-response">
          Rules for real alerts at or above a severity, for all tokens or chosen ones. They can lock the file (mode 000), stop the
          process with SIGTERM, or run a command with ZHONEYPOT_ALERT_ID, ZHONEYPOT_SEVERITY and ZHONEYPOT_TOKEN_PATH set. Stopping a
          process only works for processes running as your user.
        </Term>
        <Term name="Unusual hours">
          After five accesses, a token that is touched at an hour or on a day making up less than 5% of its history raises the alert by
          one severity level.
        </Term>
      </dl>
    ),
  },
  {
    id: "webhooks",
    title: "Webhooks",
    body: (
      <>
        <P>
          Add a webhook in Settings to get alerts on your phone or in a chat. Discord and Slack addresses are recognised and get a
          formatted message. Anything else receives the full alert as JSON with a short summary and the token path added. Use Send test
          to check the address works.
        </P>
        <P>
          With the network log on, every request is recorded with its time, host and result. The full address is never stored, because
          webhook addresses usually contain a secret.
        </P>
      </>
    ),
  },
  {
    id: "requirements",
    title: "System notes",
    body: (
      <>
        <P>
          ZHoneyPot uses inotify, so it runs on Linux. Each token takes one watch, a repository token takes one per folder. If your
          system allows fewer than 8192 watches, Overview shows a warning. To raise the limit for good:
        </P>
        <Cmd>{"echo fs.inotify.max_user_watches=65536 | sudo tee /etc/sysctl.d/90-zhoneypot.conf\nsudo sysctl --system"}</Cmd>
        <P>
          Tokens are only watched while ZHoneyPot runs. Keep &ldquo;Start when you log in&rdquo; and &ldquo;Keep watching after closing
          the window&rdquo; on in Settings. Desktop notifications need a notification daemon, which every major desktop has.
        </P>
      </>
    ),
  },
  {
    id: "faq",
    title: "Questions",
    body: (
      <dl>
        <Term name="How do I remove everything it placed?">
          Tokens, then the menu next to New token, then Remove all tokens. Each decoy is deleted along with any folders ZHoneyPot
          created for it, as long as you haven&rsquo;t put your own files in them. Settings has the same option under Start over, plus a
          full reset that also wipes alerts, rules and settings.
        </Term>
        <Term name="Will it overwrite my real files?">
          No. ZHoneyPot refuses to create a token where anything already exists, and templates and suggestions pick a free name instead.
        </Term>
        <Term name="Does it slow file access?">
          No. inotify is notified by the kernel after the access has happened, so nothing waits on ZHoneyPot.
        </Term>
        <Term name="Can tokens live outside my home folder?">
          Anywhere you can write. Paths like /opt or /var/backups usually need root.
        </Term>
        <Term name="Can I keep a record of an alert?">
          Open it and use Export report for Markdown or JSON. Every alert is also appended to ~/.local/share/zhoneypot/alerts.jsonl as it
          happens.
        </Term>
        <Term name="What happens if ZHoneyPot crashes?">
          Nothing is watched until it starts again. With autostart on, that happens at your next login. Tokens stay on disk in the
          meantime.
        </Term>
        <Term name="What about network canary tokens?">
          Tokens that alert when a stolen key is used somewhere else are planned. Today every token is a local file watched on this
          machine.
        </Term>
      </dl>
    ),
  },
];

export function Guide() {
  const [active, setActive] = useState(CHAPTERS[0].id);
  const root = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const toc = useRef<HTMLElement>(null);

  useEffect(() => {
    const scroller = document.querySelector("main");
    const sections = root.current?.querySelectorAll<HTMLElement>("[data-chapter]");
    if (!scroller || !sections) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive((visible[0].target as HTMLElement).dataset.chapter!);
      },
      { root: scroller, rootMargin: "0px 0px -65% 0px", threshold: 0 },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const link = toc.current?.querySelector<HTMLElement>(`[data-target="${active}"]`);
    if (!link || !marker.current) return;
    gsap.to(marker.current, { y: link.offsetTop, height: link.offsetHeight, autoAlpha: 1, duration: 0.35, ease: "settle" });
  }, [active]);

  const jump = (id: string) => {
    const scroller = document.querySelector("main");
    const target = root.current?.querySelector(`[data-chapter="${id}"]`);
    if (!scroller || !target) return;
    gsap.to(scroller, { scrollTo: { y: target, offsetY: 24 }, duration: 0.7, ease: "snap" });
  };

  return (
    <div ref={root}>
      <PageHeader title="Guide" lede="How ZHoneyPot works and what to do when it speaks up." />
      <Callout tone="info" className="mb-10 max-w-[76ch]">
        You&rsquo;re running the 0.1 public beta. Back up ~/.local/share/zhoneypot/ before upgrading, since the database layout may still
        change. Report problems at github.com/TheHolyOneZ/ZHoneyPot.
      </Callout>

      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-12">
        <nav ref={toc} className="sticky top-6 self-start" aria-label="Guide contents">
          <span ref={marker} aria-hidden className="invisible absolute left-0 top-0 w-[2px] rounded-full bg-honey" />
          <ul className="space-y-0.5 border-l border-line">
            {CHAPTERS.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  data-target={c.id}
                  onClick={() => jump(c.id)}
                  className={cn(
                    "block w-full py-1.5 pl-4 text-left text-ui transition-colors duration-150",
                    active === c.id ? "font-medium text-ink" : "text-ink-3 hover:text-ink-2",
                  )}
                >
                  {c.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-14 pb-[40vh]">
          {CHAPTERS.map((c) => (
            <section key={c.id} data-chapter={c.id} className="space-y-4">
              <h2 className="heading text-[30px]">{c.title}</h2>
              {c.body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

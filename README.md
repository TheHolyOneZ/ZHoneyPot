<div align="center">

<img src="public/logo.png" alt="ZHoneyPot" width="120" height="120" style="border-radius: 24px;" />

# ZHoneyPot

**Local-first honeypot toolkit for security-conscious individuals**

[![Version](https://img.shields.io/badge/version-0.1.1--beta-orange?style=flat-square)](https://zsync.eu/zhoneypot)
[![License](https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Linux-lightgrey?style=flat-square)](https://github.com/TheHolyOneZ/ZHoneyPot)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%20v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Built with Rust](https://img.shields.io/badge/backend-Rust-CE412B?style=flat-square&logo=rust&logoColor=white)](https://rust-lang.org)
[![Status](https://img.shields.io/badge/status-public%20beta-yellow?style=flat-square)](https://zsync.eu/zhoneypot)

<br/>

[**Download**](https://zsync.eu/zhoneypot) · [**Report a Bug**](https://github.com/TheHolyOneZ/ZHoneyPot/issues) · [**zsync.eu**](https://zsync.eu) · [**Project Page**](https://zsync.eu/zhoneypot)

</div>

---

> [!IMPORTANT]
> ZHoneyPot is in **public beta (v0.1.1)**. Core features are stable and actively used, but the database schema may change between releases. Back up `~/.local/share/zhoneypot/` before upgrading.

## What is ZHoneyPot?

ZHoneyPot places convincing **decoy files** across your filesystem — AWS credentials, SSH keys, `.env` files, kubeconfigs, Docker auth tokens — and **alerts you the instant anything touches them**.

No legitimate software reads your AWS credentials unprompted. Any access means something is wrong: malware, an intruder, or a runaway script. ZHoneyPot catches them the moment they look.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/overview-light.png">
  <img src="docs/screenshots/overview-dark.png" alt="The ZHoneyPot overview. The headline reads 2 alerts need a look, a tripwire runs across six decoys with the AWS and .env decoys lit red, and below it the recent activity list shows python3.12 reading AWS credentials next to a health panel with an intact alert chain." width="920">
</picture>

<sub>Overview after python3.12 read a decoy AWS key. The tripwire marks which decoys have open alerts.</sub>

</div>

**Unlike SaaS honeypot services:**

| | ZHoneyPot | SaaS (e.g. Canarytokens) |
|---|:---:|:---:|
| Runs entirely on your machine | ✓ | — |
| Zero telemetry | ✓ | — |
| No account required | ✓ | — |
| Works fully offline | ✓ | — |
| GUI-driven desktop app | ✓ | — |
| Free & open source | ✓ | Partial |
| Forensic process capture | ✓ | — |
| Tamper-evident alert log | ✓ | — |

---

## Features

### Decoy tokens, 10 types

| Token type | What it mimics | First suggested path |
|---|---|---|
| `aws_credentials` | AWS access key ID and secret in the AKIA format | `~/.aws/credentials` |
| `ssh_keypair` | A real ed25519 or RSA private key | `~/.ssh/id_rsa_backup` |
| `dotenv` | `.env` with a database URL, JWT secret and Stripe key | `~/projects/app/.env` |
| `git_repo` | A five-commit repository where an AWS key was committed and later removed, so it is still in the history | `~/projects/internal-tools` |
| `kube_config` | Kubernetes cluster config | `~/.kube/config` |
| `docker_config` | Docker registry auth | `~/.docker/config.json` |
| `npmrc` | npm auth token | `~/.npmrc` |
| `pypirc` | PyPI upload credentials | `~/.pypirc` |
| `passwords_txt` | Plain-text password list | `~/Documents/passwords.txt` |
| `generic_file` | Any bait file with your own content | Any path you choose |

All tokens are **format-accurate**: they match the structure of real credentials (prefixes, lengths, character sets), so they can't be spotted as fakes by looking at them.

ZHoneyPot never overwrites a file. If a suggested path already exists, it is crossed out and the next free one is offered, such as `~/.aws/credentials.bak`.

### Detection and forensics

- **Sub-second detection** with Linux `inotify`: reads, writes, renames, deletes and permission changes all raise an alert.
- **Forensic capture at the moment of access**: program path and its SHA-256, full command line, PID and the parent chain up to PID 1, user, working directory, and every established TCP connection on the machine at that moment.
- **A verdict on every alert.** Desktop indexers and file managers (GNOME localsearch/Tracker, KDE Baloo, Nautilus, Dolphin, Thunar) are labelled so you don't chase your own desktop. Shells, script interpreters and unknown programs are called out.
- **Repository decoys name the file.** Touching one file inside a fake repo reads as *"cat read deploy.sh in internal-tools repository"*.
- **BLAKE3 alert chain.** Each alert is hashed together with the one before it, so editing or deleting a stored alert breaks the chain and the Alerts page shows where. Reviewing an alert or adding a note doesn't affect it.
- **Repeats are folded.** The same access to the same token within 30 seconds stays one alert.

<p align="center">
  <img src="docs/screenshots/alert.png" alt="An alert page for python3.12 reading AWS credentials. A red verdict says python3.12 is not a program that should open this file. Below it the process panel lists the program, the command python3 /tmp/.cache/sync.py --upload, PID, user, working directory and SHA-256, the lineage runs from systemd through sshd and bash to python3.12, and the network table shows two connections to the internet." width="860">
  <br>
  <sub>One alert: what ran, who started it, and what the machine was connected to.</sub>
</p>

### Alerts

- An inbox grouped by day, with **Needs review**, **All** and **Tests** views. Mark one alert reviewed, with a note if it helps, or all of them at once.
- Export an alert as a Markdown report or JSON, or copy it as Markdown.
- Desktop notifications, urgent for critical tokens, and the unreviewed count in the tray tooltip.
- **Webhook**: JSON for any endpoint, formatted messages for Discord and Slack (detected from the address), and a **Send test** button.
- Every alert is also appended to `~/.local/share/zhoneypot/alerts.jsonl`.

<p align="center">
  <img src="docs/screenshots/inbox.png" alt="The Alerts page with an intact chain of 41 links, the Needs review view selected, and two alerts: python3.12 reading AWS credentials, marked Critical, and localsearch-extractor-3 reading a .env file, labelled Probably GNOME file indexer." width="860">
  <br>
  <sub>The inbox. The indexer read is labelled, the python read is not.</sub>
</p>

### Autonomous

- **Find gaps**: looks for the tools you use and suggests decoys that fit, only ever at free paths.
- **Self-healing**: puts a deleted decoy back after a delay you choose and watches it again.
- **Auto-response rules**: for real alerts at or above a severity, lock the file (mode 000), stop the process with SIGTERM, or run a command with `ZHONEYPOT_ALERT_ID`, `ZHONEYPOT_SEVERITY` and `ZHONEYPOT_TOKEN_PATH` set.
- **Unusual hours**: after five accesses, a read at an hour or on a day that makes up less than 5% of a token's history raises the alert one severity level.

<p align="center">
  <img src="docs/screenshots/unusual-hours.png" alt="The Unusual hours tab with a token picker set to AWS credentials, 83 recorded accesses, and two bar charts by hour of day and by day of week. Most accesses fall between 08:00 and 18:00 on weekdays, and the rare hours and weekend days are grey." width="860">
  <br>
  <sub>Access pattern for one token. Grey bars are rare enough that an access there counts as unusual.</sub>
</p>

### Templates

Deploy a sensible set in one click from Overview:

- **Developer workstation** (5 tokens): AWS keys, an SSH backup key, a project `.env`, a git repository with a leaked secret in its history, and a password list.
- **Minimal** (3 tokens): AWS keys, an SSH key and a password list.
- **Server** (3 tokens): root AWS keys, a backup cron script with a database password, and a production SQL dump. Uses system paths when writable, otherwise `~/srv`.

Deploying a template again skips everything that is already in place.

### Desktop app

- Its own title bar: drag to move, double-click to maximize, and window buttons that match the app.
- Closes to the tray and keeps watching, starts at login, can start hidden, and only ever runs once.
- Warns on Overview when `fs.inotify.max_user_watches` is too low, with the command to raise it.
- Light and dark themes, or follow the system.
- Dropdowns, menus, checkboxes and number fields all work from the keyboard, with arrow keys and type-ahead.
- **Self-test** with 10 groups: database, all 10 token generators, disk I/O, file watcher, alert pipeline, hash chain, anomaly detection, auto-response and self-healing.
- A guide inside the app that explains every alert field.

---

## Installation

### Requirements

- Linux x86_64
- Standard kernel with `inotify` support (any kernel ≥ 2.6.36)

### From prebuilt binary

> [!NOTE]
> Download the `.deb`, `.rpm` or AppImage from **<https://zsync.eu/zhoneypot>** or from [GitHub Releases](https://github.com/TheHolyOneZ/ZHoneyPot/releases).

Debian, Ubuntu, Mint:

```bash
sudo apt install ./ZHoneyPot_0.1.1_amd64.deb
```

Fedora, openSUSE, RHEL:

```bash
sudo dnf install ./ZHoneyPot-0.1.1-1.x86_64.rpm
```

Any other distribution:

```bash
chmod +x ZHoneyPot_0.1.1_amd64.AppImage
./ZHoneyPot_0.1.1_amd64.AppImage
```

Checksums for every download are in `SHA256SUMS.txt` on the same page. Put it next to the package and check before installing:

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
```

Upgrading from 0.1.0 keeps your tokens, alerts and settings. The database is updated on first start.

### Build from source

**Prerequisites:** Rust (stable), Node.js ≥ 20, pnpm

```bash
git clone https://github.com/TheHolyOneZ/ZHoneyPot
cd ZHoneyPot
pnpm install
pnpm tauri build
```

Release bundles land in `src-tauri/target/release/bundle/`.

For development with hot-reload:

```bash
pnpm tauri dev
```

> [!NOTE]
> The `linux-forensics` Cargo feature (enabled automatically on Linux) enables `/proc`-based forensic capture. It has no effect on non-Linux builds.

---

## Quick Start

1. Open ZHoneyPot and choose **New token**.
2. Pick **AWS credentials** and choose one of the suggested paths. A path that already exists is crossed out, so your real files stay untouched.
3. Choose **Review**, then **Deploy token**.
4. Open a terminal and read it:
   ```bash
   cat ~/backup/aws-credentials
   ```
5. An alert appears within a second, with the program, its parent chain and the network state.

<p align="center">
  <img src="docs/screenshots/create.png" alt="The New token page on step 2, Place it. AWS credentials is chosen, the path field holds ~/backup/aws-credentials with the note Free, ZHoneyPot will create this file here, the suggestions ~/.aws/credentials and ~/.aws/credentials.bak are crossed out because they are taken, and the name field says AWS backup keys." width="860">
  <br>
  <sub>Placing a token. Taken paths are crossed out and the field confirms the chosen one is free.</sub>
</p>

**Or use a template:** on first start, Overview → *Start with a template* → **Developer workstation** places 5 decoys in one go.

### Removing what ZHoneyPot deployed

Decoys are ordinary files, so remove them through the app rather than by hand, otherwise self-healing may put them back.

- **Some tokens:** Tokens → tick the rows → **Remove** in the bar that appears. Leave *Also delete the decoy files* on.
- **All tokens:** Tokens → **⋯** → **Remove all tokens**, or Settings → Start over → **Remove all**.
- **Everything:** Settings → Start over → **Reset ZHoneyPot** removes every decoy, then wipes alerts, rules and settings.

Folders that ZHoneyPot created for a decoy (for example `~/projects/internal-api/`) are removed with it, but only if they are empty, so nothing of yours is touched. To uninstall afterwards, remove the package and delete `~/.local/share/zhoneypot/` and `~/.local/state/zhoneypot/`.

<p align="center">
  <img src="docs/screenshots/remove.png" alt="The Remove 2 tokens dialog over the Tokens page. It lists ~/.ssh/id_rsa_backup and ~/projects/internal-api/.env, has Also delete the decoy files checked, and notes that the folder ~/projects/internal-api is removed too, but only if it ends up empty." width="860">
  <br>
  <sub>Removing two tokens. The dialog lists every file and folder it will delete.</sub>
</p>

> [!NOTE]
> In 0.1.0, deleting a token kept its file on disk by default, and folders were not tracked. Decoys removed that way are no longer known to ZHoneyPot and have to be deleted by hand.

---

## Privacy

> [!IMPORTANT]
> ZHoneyPot makes **zero outbound network requests** with default settings.
>
> The only traffic it ever sends is to **your own** configured webhook URL. Every request is recorded (time, host, result; never the full URL) in the network log under Settings → Privacy. There is no telemetry, no auto-update probe, and no crash reporting.

This is verifiable: run `sudo tcpdump -i any` with default settings and observe zero outbound connections.

---

## Data & Storage

| Path | Contents |
|---|---|
| `~/.local/share/zhoneypot/zhoneypot.db` | SQLite (WAL mode) — tokens, alerts, chain, settings |
| `~/.local/share/zhoneypot/alerts.jsonl` | Append-only alert mirror |
| `~/.config/zhoneypot/` | Config directory |
| `~/.local/state/zhoneypot/logs/` | Structured rolling logs |

---

## Tech Stack

<details>
<summary>Backend — Rust</summary>

| Crate | Purpose |
|---|---|
| `tauri` v2 | Desktop shell — no Electron, native OS WebView |
| `tokio` | Async runtime |
| `notify` + `notify-debouncer-full` | inotify file watching with 300 ms debounce |
| `sqlx` + SQLite | Async queries, embedded migrations, WAL mode |
| `blake3` | BLAKE3 cryptographic hash chain |
| `procfs` | Linux `/proc` forensic snapshots |
| `ed25519-dalek` + `rsa` + `ssh-key` | Real SSH keypair generation |
| `git2` | Fake git repository construction |
| `reqwest` (rustls) | Webhook HTTP delivery — no OpenSSL |
| `uuid` v7 | Sortable unique IDs |
| `tracing` + `tracing-appender` | Structured rolling-file logging |

</details>

<details>
<summary>Frontend — TypeScript + React</summary>

| Library | Purpose |
|---|---|
| React 19 + TypeScript 5 | UI |
| Vite 7 | Build tooling with instant HMR |
| TanStack Router | Type-safe client-side routing |
| TanStack Query | Server-state caching and automatic invalidation |
| Tailwind CSS v4 | Utility-first styling with CSS variable dark mode |
| GSAP (Flip, DrawSVG, SplitText, ScrambleText) | Motion |
| Sonner | Toasts |
| Big Shoulders, Hanken Grotesk, Martian Mono | Bundled typefaces, no font CDN |
| Lucide React | Icons |

</details>

---

## Roadmap

> [!NOTE]
> These are planned for post-beta milestones — not promised dates.

- [x] Release pipeline that builds the `.deb`, `.rpm` and AppImage on GitHub Actions
- [ ] Windows support (file watcher + forensics layer)
- [ ] macOS support
- [ ] Network canary tokens (DNS / HTTP callback server companion)
- [ ] Plugin API (declarative TOML plugins in `~/.config/zhoneypot/plugins/`)
- [ ] Decoy density heatmap on Overview

---

## License

ZHoneyPot is free software under the **GNU General Public License v3.0**.

You can use, modify, and distribute it freely. Any derivative work **must also be released under GPL v3** — this prevents closed-source forks of a tool you're trusting to protect your machine.

For a security tool, open source is not optional. You should be able to read exactly what it does.

→ [`LICENSE`](LICENSE)

---

## Author

<div align="center">

<img src="public/logo.png" width="72" height="72" style="border-radius: 50%; margin-bottom: 8px;" alt="TheHolyOneZ"/>

**TheHolyOneZ**

*Security tooling · Systems programming · Open source*

<br/>

[![GitHub](https://img.shields.io/badge/GitHub-TheHolyOneZ-181717?style=for-the-badge&logo=github)](https://github.com/TheHolyOneZ)
&nbsp;
[![Website](https://img.shields.io/badge/Web-zsync.eu-0A66C2?style=for-the-badge&logo=googlechrome&logoColor=white)](https://zsync.eu)
&nbsp;
[![Project](https://img.shields.io/badge/Project-ZHoneyPot-orange?style=for-the-badge)](https://zsync.eu/zhoneypot)

</div>

---

<div align="center">

**ZHoneyPot v0.1.1-beta** · GPL-3.0 · Linux · Built with Tauri v2 + Rust + React

*Your threat intelligence stays yours.*

</div>

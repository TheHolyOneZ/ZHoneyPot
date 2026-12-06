# Changelog

All notable changes to ZHoneyPot are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.1] — 2026-12-06

A new interface, a proper way to remove what ZHoneyPot placed, and fixes for
the bugs found while testing every part of the app end to end. If you used
0.1.0, read the first item below.

### Fixed

- **Creating a token could replace a real file.** 0.1.0 wrote the decoy
  without checking whether something was already at that path. Its suggested
  path for AWS keys was `~/.aws/credentials`, and Find gaps suggested it
  whenever `~/.aws` existed, so real AWS keys there were replaced by the
  decoy. ZHoneyPot now refuses any path that is taken, and suggestions and
  templates pick a free name such as `credentials.bak` instead. If you created
  tokens with 0.1.0, check that your real credential files are still yours.
- **Reviewing an alert made the alert chain report tampering.** The chain
  covered the reviewed mark and the note, so marking any alert reviewed broke
  it. It now covers only what can't change. Chains from 0.1.0 verify again
  after updating, including ones that were rebuilt.
- **Repository decoys didn't alert when a file inside them was opened.** Only
  events on the folder itself matched the token. Opening a file inside now
  raises an alert that names it, such as "cat read deploy.sh in internal-tools
  repository".
- **Removing a token could fail or leave things behind.** A token with alerts
  could run into a database error, the decoy stayed on disk unless you asked
  otherwise, repository decoys were never deleted, and the old path stayed
  watched. Removal now works for any token and cleans up after itself.
- **Restored tokens weren't watched.** Self-healing wrote the file back, but
  nothing watched it again until ZHoneyPot restarted.
- **Permission changes were reported as writes.** They now show as
  Permissions.
- **Keep a network log recorded nothing.** It now records every webhook
  request with its time, host and result, under Settings, Privacy.
- **The full webhook address was written to the log file.** Webhook addresses
  usually contain a secret, so only the host is logged now.

### Added

- **Remove what ZHoneyPot placed.** On Tokens, tick the tokens and choose
  Remove in the bar that appears, or use Remove all tokens from the ⋯ menu or
  in Settings under Start over. The dialog lists every file it deletes.
  Folders ZHoneyPot created for a decoy go too, but only if they are empty.
- **Export an alert** as a Markdown report or JSON, or copy it as Markdown.
- **Send test** next to the webhook address, to check it works before an alert
  depends on it.
- **Mark all reviewed** in the inbox, and the number of alerts that need a
  look next to Alerts in the sidebar.
- Right-click a path or a hash to copy it.
- **An AppImage** next to the `.deb` and `.rpm`, for other distributions. All
  three are now built on GitHub Actions and come with `SHA256SUMS.txt`.

### Changed

- **A new interface.** ZHoneyPot draws its own title bar instead of the
  system one, uses new typefaces, and words every alert plainly, such as
  "python3.12 read AWS credentials", with a verdict on whether that program
  should open the file at all.
- Dropdowns, checkboxes, menus, tooltips and number fields are drawn by the
  app instead of the system, and all of them work from the keyboard.
- Removing a token deletes its decoy file too, unless you untick it.
- Deploying a template again skips everything that is already in place.

## [0.1.0] — 2026-05-22

The first public beta: ten decoy types, inotify detection with process and
network capture, a BLAKE3 alert chain, desktop and webhook alerts, and the
autonomous scanner, self-healing, auto-response rules and unusual-hours
detection.

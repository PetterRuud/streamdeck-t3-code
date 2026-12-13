# Marketplace listing (Maker Console)

Draft copy and checklist for the Elgato Marketplace submission. Guidelines:
https://docs.elgato.com/guidelines/stream-deck/plugins and https://docs.elgato.com/guidelines/products

## Name

- Marketplace: **Plugin T3 Code** (≤ 30 characters, includes "Plugin")
- Manifest `Name` and `Category`: **T3 Code**

"T3 Code" is T3 Tools' product name. Ask them for permission before submitting, and keep
"Not affiliated with T3 Tools." in the description.

## Description (250–1,500 characters, plain text in the first 250)

Keep an eye on your T3 Code coding agents without leaving what you're doing. See each thread's status, approve or stop agents, watch your Claude and Codex usage limits and context window, and dictate into the composer with push-to-talk, right from your Stream Deck.

Actions:
- Thread Status: shows whether a thread is working, waiting for approval, needs input, failed or done. Press to open the thread.
- Approve: lights up when an agent waits for approval. Press to approve, hold to decline.
- Stop: turns red while a turn runs. Press to stop it.
- Usage Limits: how much of your Claude or Codex session and weekly limits is left, with a reset countdown. Works on Stream Deck + dials too.
- Context Window: how much of a thread's context window is left.
- Push to Talk: hold to dictate into T3 Code.

Every thread key can follow one thread or pick the most urgent one automatically.

Requirements: the T3 Code desktop app running on the same computer. The plugin pairs with it on its own the first time, with read and operate access only. Push to Talk needs voice input set up in T3 Code, and sends T3 Code's dictation shortcut to the app window.

Not affiliated with T3 Tools.

<!-- ~1,180 characters. Re-count after edits. -->

## Release notes — 0.1.0.0

First release: Thread Status, Approve, Stop, Usage Limits (key and dial), Context Window and Push to Talk.

## Assets

| Asset | Spec | Status |
| --- | --- | --- |
| App icon | 288 × 288 PNG | `app-icon.png` (redo if the name/logo changes) |
| Thumbnail | 1920 × 960 PNG, static, English text | `thumbnail.png` |
| Gallery | 3–10 items; images 1920 × 960 PNG; video MP4 1920 × 1080, keep under 50 MB | `gallery-1.png` … `gallery-4.png` (regenerate with `pnpm gallery`) |
| Demo video | Recommended: the Usage Limits key needs a paid Claude/Codex plan | Optional |

## Additional links

- Support: https://github.com/PetterRuud/streamdeck-t3-code/issues (repo must be public first)
- Privacy policy: not required, the plugin collects no data and only talks to the local T3 Code server.

## Before submitting

- [x] Decide the name: "Plugin T3 Code" (manifest "T3 Code").
- [ ] Ask T3 Tools for permission to use the name and the T3 mark in the icons.
- [ ] Manifest `Author` matches the Marketplace organization name exactly.
- [x] Make the GitHub repo public (manifest `URL`, `SupportURL` and the settings panel's "Setup help" link point to it), and add a license (MIT).
- [ ] Test on macOS (manifest declares macOS 12+).
- [ ] Declare AI usage in Maker Console.
- [ ] Check the name is unique on the Marketplace.
- [ ] `pnpm build && pnpm validate && streamdeck pack com.petter.t3code.sdPlugin`

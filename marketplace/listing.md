# Marketplace listing (Maker Console)

Draft copy and checklist for the Elgato Marketplace submission. Guidelines:
https://docs.elgato.com/guidelines/stream-deck/plugins and https://docs.elgato.com/guidelines/products

## Name

- Marketplace: **Turnkey Plugin for T3 Code** (26 characters, includes "Plugin")
- Manifest `Name` and `Category`: **Turnkey for T3 Code**

"T3 Code" is T3 Tools' trademark. Their policy (TRADEMARK.md in github.com/pingdotgg/t3code)
allows factual references only if the project is prominently marked unofficial, so the
description opens with the disclaimer, and the thumbnail and readme carry it too.
Don't use T3 logos or icons anywhere.

## Description (250–1,500 characters, plain text in the first 250)

Unofficial plugin for T3 Code, not affiliated with or endorsed by T3 Tools. Keep an eye on your coding agents without leaving what you're doing: see each thread's status, approve or stop agents, watch your Claude and Codex usage limits and context window, and dictate into the composer with push-to-talk, right from your Stream Deck.

Actions:
- Thread Status: shows whether a thread is working, waiting for approval, needs input, failed or done. Press to open the thread.
- Approve: lights up when an agent waits for approval. Press to approve, hold to decline.
- Stop: turns red while a turn runs. Press to stop it.
- Usage Limits: how much of your Claude or Codex session and weekly limits is left, with a reset countdown. Works on Stream Deck + dials too.
- Context Window: how much of a thread's context window is left.
- Push to Talk: hold to dictate into T3 Code.

Every thread key can follow one thread or pick the most urgent one automatically.

Requirements: the T3 Code desktop app running on the same computer. The plugin pairs with it on its own the first time, with read and operate access only. Push to Talk needs voice input set up in T3 Code, and sends T3 Code's dictation shortcut to the app window.

Turnkey is an independent project. "T3 Code" is a trademark of T3 Tools, Inc.

<!-- ~1,300 characters. Re-count after edits. -->

## Release notes — 0.1.0.0

First release: Thread Status, Approve, Stop, Usage Limits (key and dial), Context Window and Push to Talk.

## Assets

| Asset | Spec | Status |
| --- | --- | --- |
| App icon | 288 × 288 PNG | `app-icon.png` |
| Thumbnail | 1920 × 960 PNG, static, English text | `thumbnail.png` |
| Gallery | 3–10 items; images 1920 × 960 PNG; video MP4 1920 × 1080, keep under 50 MB | `gallery-1.png` … `gallery-4.png` (regenerate everything with `pnpm assets`) |
| Demo video | Recommended: the Usage Limits key needs a paid Claude/Codex plan | Optional |

## Additional links

- Support: https://github.com/PetterRuud/streamdeck-t3-code/issues (repo must be public first)
- Privacy policy: not required, the plugin collects no data and only talks to the local T3 Code server.

## Before submitting

- [x] Rename away from T3's branding: "Turnkey for T3 Code", own key logo, unofficial disclaimer.
- [ ] Manifest `Author` matches the Marketplace organization name exactly.
- [x] Make the GitHub repo public (manifest `URL`, `SupportURL` and the settings panel's "Setup help" link point to it), and add a license (MIT).
- [ ] Test on macOS (manifest declares macOS 12+).
- [ ] Declare AI usage in Maker Console.
- [ ] Check the name is unique on the Marketplace.
- [ ] `pnpm build && pnpm validate && streamdeck pack com.petter.turnkey.sdPlugin`

# Marketplace listing (Maker Console)

Draft copy and checklist for the Elgato Marketplace submission. Guidelines:
https://docs.elgato.com/guidelines/stream-deck/plugins and https://docs.elgato.com/guidelines/products

## Name

TBD — depends on whether T3 Tools gives permission to use "T3 Code".
Marketplace name must include the product category (e.g. "… Plugin"), be ≤ 30 characters,
and not use another company's mark as if it were yours. Keep manifest `Name` and `Category` in step with it.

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
| Thumbnail | 1920 × 960 PNG, static, English text | TODO |
| Gallery | 3–10 items; images 1920 × 960 PNG; video MP4 1920 × 1080, keep under 50 MB | TODO |
| Demo video | Recommended: the Usage Limits key needs a paid Claude/Codex plan | Optional |

## Additional links

- Support: https://github.com/PetterRuud/streamdeck-t3-code/issues (repo must be public first)
- Privacy policy: not required, the plugin collects no data and only talks to the local T3 Code server.

## Before submitting

- [ ] Decide the name (permission from T3 Tools, or an unofficial name) and replace the T3 mark in the icons if needed. UUIDs can't change after publishing.
- [ ] Manifest `Author` matches the Marketplace organization name exactly.
- [x] Make the GitHub repo public (manifest `URL`, `SupportURL` and the settings panel's "Setup help" link point to it), and add a license (MIT).
- [ ] Test on macOS (manifest declares macOS 12+).
- [ ] Declare AI usage in Maker Console.
- [ ] Check the name is unique on the Marketplace.
- [ ] `pnpm build && pnpm validate && streamdeck pack com.petter.t3code.sdPlugin`

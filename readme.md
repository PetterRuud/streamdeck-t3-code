# T3 Code for Stream Deck

> **Unofficial.** This is an independent, personal Stream Deck plugin. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. "T3 Code" and the T3 logo are trademarks of T3 Tools, Inc.

Stream Deck keys for the [T3 Code](https://github.com/pingdotgg/t3code) desktop app: see what your agents are doing, approve or stop them, keep an eye on usage limits, and dictate with push-to-talk.

## Actions

| Action | Shows | Press |
| --- | --- | --- |
| **Thread Status** | The status a thread has in the T3 Code sidebar: Working (with elapsed time), Approve, Input, Failed, Done, Idle. In *Automatic* mode it follows the most urgent thread, and a badge counts threads waiting on you. | Opens the thread in T3 Code. |
| **Approve** | Turns amber when an agent is waiting for approval (command, file change, permission…). | Approves. Hold (0.7 s) to decline. Questions that need typed answers open the thread instead. |
| **Stop** | Turns red while a turn is running. | Stops the turn. |
| **Usage Limits** | How much of your provider limits is left (Claude/Codex session, weekly…), as a ring, plus a reset countdown. | Cycles through the limit windows. On a dial, the touch strip shows every window as a bar; turn to switch provider, press to refresh. |
| **Context Window** | How much of a thread's context window is left (`150k / 1M`). | Opens the thread. |
| **Push to Talk** | A mic that turns red while you talk. | Hold to dictate into the T3 Code composer (or tap to start and stop, if you pick that mode). Pick a thread to jump to it first. |

Every key that follows a thread can either follow one specific thread or *Automatic*. Automatic picks threads in this order: approvals, then questions, failures, running work, finished work.

## Connecting

T3 Code runs a local server (its address is in `~/.t3/userdata/server-runtime.json`). The plugin connects to it the same way the T3 Code apps do: Effect RPC over the `/ws` WebSocket, with live `orchestration.subscribeShell`, `subscribeServerConfig` and `orchestration.subscribeThread` streams.

**Pairing happens on its own the first time.** The plugin runs the `t3` CLI that ships with the desktop app (`t3 auth pairing create`) to get a one-time code. It trades that code for a bearer token with only `orchestration:read` and `orchestration:operate` scopes, and keeps the token in Stream Deck's global settings.

- The plugin shows up in T3 Code under **Settings → Authorized clients** as "Stream Deck".
- If you revoke it there, the keys switch to *Press to pair* and the plugin won't pair again until you ask it to.
- If the CLI isn't available, create a pairing code in Authorized clients and paste it into any key's settings.
- Tokens last 30 days. When one expires, the plugin pairs again by itself.

## How push-to-talk works

T3 Code's dictation (`composer.dictation`, default <kbd>Ctrl/Cmd</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>) only listens inside the app window. There is no API for it, so the plugin does this:

1. Brings T3 Code to the front.
2. Holds the shortcut down for as long as you hold the key, then releases it.

- **Windows:** the keystrokes are sent by a small long-running PowerShell helper (`keybd_event`), so no native modules are needed.
- **macOS:** the keystroke is sent with AppleScript (System Events), which can't hold a key chord down, so *Hold to talk* taps the shortcut when you press and again when you let go. The plugin waits for T3 Code to be the frontmost app before it sends the shortcut, so it doesn't go to another app.
  - macOS has to allow Stream Deck to send keystrokes: **System Settings → Privacy & Security → Accessibility**, and **Automation → System Events**. If it's blocked, the key shows an error and the plugin log says what to allow.

In T3 Code's default *auto* voice mode, holding the shortcut for at least 300 ms acts as push-to-talk, and a quick tap toggles dictation on or off. The plugin reads your binding from `~/.t3/userdata/keybindings.json`, so a custom shortcut works too.

## Development

You need Node.js 24 and Stream Deck 7.1 or newer.

```sh
pnpm install
pnpm test        # unit tests (vitest)
pnpm typecheck
pnpm build       # bundles to com.petter.t3code.sdPlugin/bin
pnpm watch       # rebuild and restart the plugin on change
pnpm validate
streamdeck link com.petter.t3code.sdPlugin
```

Source layout:

- `src/t3/` is the client for the T3 Code server:
  - `rpc.ts`: the Effect RPC wire protocol.
  - `local.ts`: finding the server, pairing, and deep links.
  - `client.ts`: the live state and the commands.
  - `types.ts`: the parts of t3code's contracts the plugin uses.
- `src/status.ts` works out a thread's status. It follows the rules of the sidebar's `resolveThreadStatusPill`.
- `src/render.ts` draws the keys and the dial as SVG.
- `src/keys.ts` sends the dictation keystrokes, and `src/launch.ts` opens `t3code://threads/<env>/<thread>` links.
- `scripts/icons.mjs` regenerates the SVG icons. The plugin icon PNGs (`imgs/plugin/icon*.png`) and `marketplace/app-icon.png` were drawn separately.
- `pnpm gallery` (`scripts/gallery.ts`) renders `marketplace/` images from the real key drawings. It needs Edge or Chrome.

The plugin talks to an internal T3 Code API (orchestration protocol v2, tested against server 0.1.9), so a future T3 Code update could break it.

## License

[MIT](LICENSE)

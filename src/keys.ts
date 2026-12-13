import { type ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

import { findAppExecutable, t3Home } from './t3/local';

/**
 * Brings the T3 Code window forward and presses/releases its dictation shortcut.
 *
 * t3code's dictation (`composer.dictation`, default mod+shift+d) only listens
 * inside the focused app window — there is no RPC or global hotkey — so the
 * plugin sends the real keystrokes. In the app's default "auto" voice mode a
 * press held ≥300 ms stops on release (push-to-talk) and a tap toggles.
 */

export const DEFAULT_DICTATION_SHORTCUT = 'mod+shift+d';
const APP_BUNDLE_ID = 'com.t3tools.t3code';

/** Reads the user's dictation binding from `~/.t3/userdata/keybindings.json`. */
export async function dictationShortcut(): Promise<string> {
  try {
    const raw = await fs.readFile(path.join(t3Home(), 'userdata', 'keybindings.json'), 'utf8');
    const bindings = JSON.parse(raw) as { key?: string; command?: string; when?: string }[];
    const match =
      bindings.find((b) => b.command === 'composer.dictation' && b.when?.startsWith('!')) ??
      bindings.find((b) => b.command === 'composer.dictation');
    if (match?.key) return match.key;
  } catch {
    // default below
  }
  return DEFAULT_DICTATION_SHORTCUT;
}

const WIN_MODIFIERS: Record<string, number> = {
  mod: 0x11,
  ctrl: 0x11,
  control: 0x11,
  shift: 0x10,
  alt: 0x12,
  option: 0x12,
  meta: 0x5b,
  cmd: 0x5b,
  win: 0x5b,
};

const WIN_NAMED: Record<string, number> = {
  space: 0x20,
  enter: 0x0d,
  escape: 0x1b,
  esc: 0x1b,
  tab: 0x09,
  backspace: 0x08,
  '.': 0xbe,
  ',': 0xbc,
  '/': 0xbf,
  ';': 0xba,
  "'": 0xde,
  '[': 0xdb,
  ']': 0xdd,
  '-': 0xbd,
  '=': 0xbb,
  '`': 0xc0,
};

/** "mod+shift+d" → Windows virtual-key codes, modifiers first. */
export function windowsKeyCodes(shortcut: string): number[] {
  const parts = shortcut.toLowerCase().split('+').filter(Boolean);
  const codes: number[] = [];
  for (const part of parts) {
    const mod = WIN_MODIFIERS[part];
    if (mod !== undefined) codes.push(mod);
    else if (WIN_NAMED[part] !== undefined) codes.push(WIN_NAMED[part]);
    else if (/^f([1-9]|1\d|2[0-4])$/.test(part)) codes.push(0x6f + Number(part.slice(1)));
    else if (/^[a-z0-9]$/.test(part)) codes.push(part.toUpperCase().charCodeAt(0));
    else throw new Error(`unsupported key "${part}" in shortcut "${shortcut}"`);
  }
  return codes;
}

/** Helper script: reads `focus <exe>`, `down <vk…>`, `up <vk…>` lines and answers `ok`/`err …`. */
const WINDOWS_HELPER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class SdKeys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
function Find-Window([string]$exe) {
  $name = [System.IO.Path]::GetFileNameWithoutExtension($exe)
  Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
}
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $parts = $line.Split(' ', 2)
    switch ($parts[0]) {
      'focus' {
        $p = Find-Window $parts[1]
        if ($null -eq $p) { [Console]::Out.WriteLine('err no-window'); continue }
        $h = $p.MainWindowHandle
        [uint32]$fgPid = 0
        [void][SdKeys]::GetWindowThreadProcessId([SdKeys]::GetForegroundWindow(), [ref]$fgPid)
        $fgName = (Get-Process -Id $fgPid -ErrorAction SilentlyContinue).ProcessName
        if ($fgName -ne $p.ProcessName) {
          if ([SdKeys]::IsIconic($h)) { [void][SdKeys]::ShowWindow($h, 9) }
          # Windows only lets the process that sent the last input take the foreground.
          [SdKeys]::keybd_event(0x10, 0, 0, [UIntPtr]::Zero)
          [SdKeys]::keybd_event(0x10, 0, 2, [UIntPtr]::Zero)
          [void][SdKeys]::SetForegroundWindow($h)
          [Console]::Out.WriteLine('ok switched')
        } else { [Console]::Out.WriteLine('ok') }
      }
      'down' { foreach ($vk in $parts[1].Split(' ')) { [SdKeys]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero) }; [Console]::Out.WriteLine('ok') }
      'up'   { foreach ($vk in $parts[1].Split(' ')) { [SdKeys]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero) }; [Console]::Out.WriteLine('ok') }
      default { [Console]::Out.WriteLine('err unknown') }
    }
  } catch { [Console]::Out.WriteLine('err ' + $_.Exception.Message) }
}
`;

/** Long-lived PowerShell process that injects keystrokes (no native addon needed). */
class WindowsKeyHelper {
  private child?: ChildProcessWithoutNullStreams;
  private buffer = '';
  private waiters: ((line: string) => void)[] = [];
  private ready?: Promise<void>;

  private ensure(): Promise<void> {
    if (this.child && this.ready) return this.ready;
    const encoded = Buffer.from(WINDOWS_HELPER, 'utf16le').toString('base64');
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
      windowsHide: true,
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let nl: number;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        this.waiters.shift()?.(line);
      }
    });
    child.on('exit', () => {
      this.child = undefined;
      this.ready = undefined;
      for (const w of this.waiters.splice(0)) w('err helper exited');
    });
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('key helper did not start')), 15_000);
      this.waiters.push((line) => {
        clearTimeout(timer);
        if (line === 'ready') resolve();
        else reject(new Error(line));
      });
    });
    return this.ready;
  }

  async command(line: string): Promise<string> {
    await this.ensure();
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      this.child!.stdin.write(`${line}\n`);
    });
  }

  dispose(): void {
    this.child?.kill();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Platform-specific focus + key down/up for the dictation shortcut. */
export class DictationKeys {
  private win = process.platform === 'win32' ? new WindowsKeyHelper() : undefined;
  private held?: number[];

  /** Starts the helper early so the first press isn't slow. */
  warmUp(): void {
    void this.win?.command('noop').catch(() => undefined);
  }

  /** Focuses T3 Code and presses the shortcut down (held until {@link release}). */
  async press(shortcut: string): Promise<void> {
    if (this.win) {
      const exe = await findAppExecutable();
      if (!exe) throw new Error('T3 Code app not found');
      const focus = await this.win.command(`focus ${exe}`);
      if (focus.startsWith('err')) {
        // No window (tray/closed): launching the exe again reveals the running instance.
        spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
        await sleep(900);
        await this.win.command(`focus ${exe}`);
      } else if (focus === 'ok switched') {
        await sleep(150);
      }
      const codes = windowsKeyCodes(shortcut);
      this.held = codes;
      await this.win.command(`down ${codes.join(' ')}`);
      return;
    }
    if (process.platform === 'darwin') {
      // macOS can't hold a chord via osascript; press = tap (toggle on), release = tap (toggle off).
      await macTap(shortcut);
      return;
    }
    throw new Error('push-to-talk is not supported on this platform');
  }

  /** Releases a held shortcut (key first, then modifiers). */
  async release(shortcut: string): Promise<void> {
    if (this.win) {
      const codes = this.held ?? windowsKeyCodes(shortcut);
      this.held = undefined;
      await this.win.command(`up ${[...codes].reverse().join(' ')}`);
      return;
    }
    if (process.platform === 'darwin') await macTap(shortcut);
  }

  /** Focuses T3 Code and taps the shortcut once (press and release). */
  async tap(shortcut: string): Promise<void> {
    if (process.platform === 'darwin') {
      await macTap(shortcut);
      return;
    }
    await this.press(shortcut);
    await this.release(shortcut);
  }

  dispose(): void {
    this.win?.dispose();
  }
}

const MAC_MODIFIERS: Record<string, string> = {
  mod: 'command down',
  cmd: 'command down',
  meta: 'command down',
  shift: 'shift down',
  alt: 'option down',
  option: 'option down',
  ctrl: 'control down',
  control: 'control down',
};

/** macOS virtual key codes for keys `keystroke` can't type as characters. */
const MAC_KEY_CODES: Record<string, number> = {
  space: 49,
  enter: 36,
  return: 36,
  escape: 53,
  esc: 53,
  tab: 48,
  backspace: 51,
  delete: 51,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
};

/** Error number the script raises when T3 Code doesn't come to the front. */
const NOT_FRONTMOST = 9001;

/**
 * AppleScript that brings T3 Code to the front, waits until it really is the
 * frontmost app, then sends the shortcut once. Waiting matters: if the app is
 * still launching, the keystroke would otherwise land in whatever app is in front.
 */
export function macKeystrokeScript(shortcut: string): string[] {
  const parts = shortcut.toLowerCase().split('+').filter(Boolean);
  const key = parts.pop() ?? 'd';
  const using = parts.map((p) => {
    const mod = MAC_MODIFIERS[p];
    if (!mod) throw new Error(`unsupported modifier "${p}" in shortcut "${shortcut}"`);
    return mod;
  });
  const modifiers = using.length ? ` using {${using.join(', ')}}` : '';
  let send: string;
  if (MAC_KEY_CODES[key] !== undefined) send = `key code ${MAC_KEY_CODES[key]}${modifiers}`;
  else if (/^[a-z0-9.,/;'[\]\-=`]$/.test(key)) send = `keystroke "${key.replace(/["\\]/g, '\\$&')}"${modifiers}`;
  else throw new Error(`unsupported key "${key}" in shortcut "${shortcut}"`);
  // The app is brought forward with `open -b` first (see macTap), which needs no
  // Automation permission for T3 Code itself; only System Events is scripted here.
  return [
    'tell application "System Events"',
    '  set frontId to ""',
    '  repeat 30 times',
    '    set frontId to bundle identifier of (first application process whose frontmost is true)',
    `    if frontId is "${APP_BUNDLE_ID}" then exit repeat`,
    '    delay 0.1',
    '  end repeat',
    `  if frontId is not "${APP_BUNDLE_ID}" then error "T3 Code did not come to the front" number ${NOT_FRONTMOST}`,
    `  ${send}`,
    'end tell',
  ];
}

/** Turns osascript failures into short messages that fit on a key. */
export function macErrorMessage(stderr: string): string {
  // -1743: not allowed to send Apple events; 1002 / -25211: no Accessibility access.
  if (/-1743|\b1002\b|-25211|not allowed|assistive/i.test(stderr)) return 'Allow access';
  if (new RegExp(`\\(${NOT_FRONTMOST}\\)|did not come to the front`).test(stderr)) return 'App not in front';
  if (/-1728|-10814|can.t get application/i.test(stderr)) return 'App not found';
  return 'Failed';
}

async function macTap(shortcut: string): Promise<void> {
  const script = macKeystrokeScript(shortcut);
  await new Promise<void>((resolve, reject) => {
    execFile('/usr/bin/open', ['-b', APP_BUNDLE_ID], { timeout: 10_000 }, (error) =>
      error ? reject(new Error('App not found', { cause: error })) : resolve()
    );
  });
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/osascript', script.flatMap((line) => ['-e', line]), { timeout: 10_000 }, (error, _stdout, stderr) => {
      if (!error) return resolve();
      reject(new Error(macErrorMessage(`${stderr} ${error.message}`), { cause: error }));
    });
  });
}

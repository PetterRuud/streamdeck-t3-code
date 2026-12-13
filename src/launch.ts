import { spawn } from 'node:child_process';

import { findAppExecutable, threadLink } from './t3/local';

/**
 * Opens a thread in the T3 Code desktop app via its `t3code://threads/<env>/<thread>`
 * deep link. On Windows we hand the link to the app executable directly (what the
 * registered protocol handler does), which lands in the running instance and
 * brings its window forward.
 */
export async function openThread(environmentId: string, threadId: string): Promise<void> {
  const url = threadLink(environmentId, threadId);
  await openUrl(url);
}

/** Brings T3 Code to the front without navigating. */
export async function focusApp(): Promise<void> {
  if (process.platform === 'darwin') {
    spawn('/usr/bin/open', ['-b', 'com.t3tools.t3code'], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const exe = await findAppExecutable();
  if (exe) spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
}

async function openUrl(url: string): Promise<void> {
  if (process.platform === 'win32') {
    const exe = await findAppExecutable();
    if (exe) {
      spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

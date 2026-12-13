import { renderStop } from '../render';
import { formatElapsed, isListed, isRunning, pickThread } from '../status';
import type { ThreadShell } from '../t3/types';
import { type Control, T3Action, type ThreadSettings } from './base';

export type StopSettings = ThreadSettings;

/**
 * Stops the running turn. In `auto` mode it targets the most recently started
 * running thread; the key is red only while something is running.
 */
export class Stop extends T3Action<StopSettings> {
  override readonly manifestId = 'com.petter.turnkey.stop';
  protected override readonly ticks = true;

  private target(control: Control<StopSettings>): ThreadShell | undefined {
    const selection = control.settings.thread ?? 'auto';
    if (selection !== 'auto') {
      const thread = this.thread(selection);
      return thread && isRunning(thread) ? thread : undefined;
    }
    return [...this.t3.threads.values()]
      .filter((t) => isListed(t) && isRunning(t))
      .sort((a, b) => (b.latestRunStartedAt ?? '').localeCompare(a.latestRunStartedAt ?? ''))[0];
  }

  protected override draw(control: Control<StopSettings>): string {
    const thread = this.target(control);
    const stopping = control.local.stopping as string | undefined;
    if (stopping && thread?.id === stopping) return renderStop({ kind: 'stopping' });
    control.local.stopping = undefined;
    if (!thread) return renderStop({ kind: 'idle' });
    const count = [...this.t3.threads.values()].filter((t) => isListed(t) && isRunning(t)).length;
    return renderStop({ kind: 'running', title: thread.title, elapsed: formatElapsed(thread.latestRunStartedAt), count });
  }

  protected override async onPress(control: Control<StopSettings>): Promise<void> {
    const thread = this.target(control);
    if (!thread) return;
    control.local.stopping = thread.id;
    this.render(control);
    try {
      await this.t3.stopThread(thread);
    } catch (error) {
      control.local.stopping = undefined;
      this.render(control);
      throw error;
    }
    // Give up on the "Stopping…" screen if the server never reports the stop.
    setTimeout(() => {
      if (control.local.stopping === thread.id) {
        control.local.stopping = undefined;
        this.render(control);
      }
    }, 15_000);
  }
}

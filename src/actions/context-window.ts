import { focusApp, openThread } from '../launch';
import { renderGauge, renderGaugeMessage, renderNoThread } from '../render';
import { contextView, formatTokens, pickThread } from '../status';
import type { ThreadShell } from '../t3/types';
import { type Control, T3Action, type ThreadSettings } from './base';

export type ContextSettings = ThreadSettings;

/**
 * How much of a thread's context window is left (tokens used / model max).
 * `auto` follows the most urgent thread. Press to open the thread.
 */
export class ContextWindow extends T3Action<ContextSettings> {
  override readonly manifestId = 'com.petter.turnkey.context';

  private target(control: Control<ContextSettings>): ThreadShell | undefined {
    return pickThread(this.t3.threads.values(), control.settings.thread ?? 'auto');
  }

  /** Keeps exactly one thread subscription per control, following the target. */
  private follow(control: Control<ContextSettings>, threadId: string | undefined): void {
    if (control.local.watching === threadId && (threadId === undefined || control.local.release)) return;
    (control.local.release as (() => void) | undefined)?.();
    control.local.release = threadId && this.t3.isConnected ? this.t3.watchContext(threadId) : undefined;
    control.local.watching = control.local.release ? threadId : undefined;
  }

  protected override draw(control: Control<ContextSettings>): string {
    const thread = this.target(control);
    this.follow(control, thread?.id);
    if (!thread) return renderNoThread();
    const view = contextView(this.t3.contextUsage(thread.id));
    if (!view) return renderGaugeMessage(thread.title, 'No usage yet');
    return renderGauge({
      title: thread.title,
      remainingPercent: view.remainingPercent,
      detail: `${formatTokens(view.usedTokens)} / ${formatTokens(view.maxTokens)}`,
    });
  }

  protected override async onPress(control: Control<ContextSettings>): Promise<void> {
    const thread = this.target(control);
    const env = this.t3.environment?.environmentId;
    if (thread && env) await openThread(env, thread.id);
    else await focusApp();
  }

  protected override onRemoved(control: Control<ContextSettings>): void {
    (control.local.release as (() => void) | undefined)?.();
  }
}

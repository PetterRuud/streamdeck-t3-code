import { focusApp, openThread } from '../launch';
import { renderNoThread, renderStatus } from '../render';
import { countStates, formatElapsed, pickThread, STATE_LABEL, threadState } from '../status';
import { type Control, T3Action, type ThreadSettings } from './base';

export type ThreadStatusSettings = ThreadSettings;

/**
 * Shows a thread's status like the t3code sidebar (Working, Approve, Input,
 * Failed, Done…). In `auto` mode it follows the most urgent thread and badges
 * how many threads need you. Press to open the thread in T3 Code.
 */
export class ThreadStatus extends T3Action<ThreadStatusSettings> {
  override readonly manifestId = 'com.petter.turnkey.status';
  protected override readonly ticks = true;

  protected override draw(control: Control<ThreadStatusSettings>): string {
    const selection = control.settings.thread ?? 'auto';
    const thread = pickThread(this.t3.threads.values(), selection);
    if (!thread) return renderNoThread(selection === 'auto' ? 'No threads' : 'Thread gone');

    const state = threadState(thread);
    let detail: string | undefined;
    if (state === 'working' || state === 'connecting' || state === 'waiting') {
      detail = formatElapsed(thread.latestRunStartedAt);
    } else if (state === 'failed' && thread.lastError) {
      detail = thread.lastError;
    } else {
      detail = this.projectTitle(thread);
    }

    let badge: number | undefined;
    if (selection === 'auto') {
      const counts = countStates(this.t3.threads.values());
      badge = counts.approval + counts.input;
      const othersWorking = counts.working + counts.connecting - (state === 'working' || state === 'connecting' ? 1 : 0);
      if (othersWorking > 0 && state !== 'working') detail = `${othersWorking} working`;
      else if (othersWorking > 0) detail = `${detail} · +${othersWorking}`;
    }

    return renderStatus({ title: thread.title, state, label: STATE_LABEL[state], detail, badge });
  }

  protected override async onPress(control: Control<ThreadStatusSettings>): Promise<void> {
    const thread = pickThread(this.t3.threads.values(), control.settings.thread ?? 'auto');
    const env = this.t3.environment?.environmentId;
    if (thread && env) await openThread(env, thread.id);
    else await focusApp();
  }
}

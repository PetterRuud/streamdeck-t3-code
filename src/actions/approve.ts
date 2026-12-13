import { openThread } from '../launch';
import { renderApprove } from '../render';
import { hasPendingApproval, pickThread } from '../status';
import type { ApprovalDecision, PendingRequestKind, ThreadShell } from '../t3/types';
import { type Control, T3Action, type ThreadSettings } from './base';

export type ApproveSettings = ThreadSettings & {
  /** What a short press sends. */
  decision?: 'accept' | 'acceptForSession';
  /** Hold the key this long to decline instead. */
  holdToDecline?: boolean;
};

const HOLD_MS = 700;
const SENT_MS = 1200;

const REQUEST_LABEL: Record<PendingRequestKind, string> = {
  command: 'Run command',
  'file-read': 'Read file',
  'file-change': 'Edit files',
  'mcp-elicitation': 'MCP request',
  permission: 'Permission',
  dynamic_tool_call: 'Tool call',
  user_input: 'Question',
  auth_refresh: 'Sign in',
};

function needsYou(t: ThreadShell): boolean {
  return hasPendingApproval(t) || t.pendingRuntimeRequest?.kind === 'user_input';
}

/**
 * Answers t3code approval requests. Lights up amber when a thread is waiting
 * for approval; press to approve, hold to decline. Questions (user input) open
 * the thread instead, since they need typed answers.
 */
export class Approve extends T3Action<ApproveSettings> {
  override readonly manifestId = 'com.petter.turnkey.approve';

  private target(control: Control<ApproveSettings>): ThreadShell | undefined {
    const thread = pickThread(this.t3.threads.values(), control.settings.thread ?? 'auto', needsYou);
    return thread && needsYou(thread) ? thread : undefined;
  }

  protected override draw(control: Control<ApproveSettings>): string {
    const sent = control.local.sent as { decision: 'approved' | 'declined'; until: number } | undefined;
    if (sent && Date.now() < sent.until) return renderApprove({ kind: 'sent', decision: sent.decision });

    const thread = this.target(control);
    if (!thread) return renderApprove({ kind: 'none' });
    if (!hasPendingApproval(thread)) return renderApprove({ kind: 'input', title: thread.title });

    const count = [...this.t3.threads.values()].filter(hasPendingApproval).length;
    const hold = control.settings.holdToDecline !== false;
    return renderApprove({
      kind: 'pending',
      title: thread.title,
      request: REQUEST_LABEL[thread.pendingRuntimeRequest!.kind] ?? 'Request',
      count: control.settings.thread && control.settings.thread !== 'auto' ? 1 : count,
      hint: hold ? 'hold: decline' : 'press: approve',
    });
  }

  protected override onPress(control: Control<ApproveSettings>): void {
    const thread = this.target(control);
    control.local.pressThread = thread?.id;
    control.local.declined = false;
    if (!thread || !hasPendingApproval(thread) || control.settings.holdToDecline === false) return;
    control.local.holdTimer = setTimeout(() => {
      control.local.holdTimer = undefined;
      control.local.declined = true;
      void this.answer(control, thread, 'decline');
    }, HOLD_MS);
  }

  protected override async onRelease(control: Control<ApproveSettings>): Promise<void> {
    clearTimeout(control.local.holdTimer as ReturnType<typeof setTimeout> | undefined);
    control.local.holdTimer = undefined;
    if (control.local.declined) return;

    const thread = this.thread(control.local.pressThread as string | undefined);
    if (!thread) {
      this.flash(control, false);
      return;
    }
    if (thread.pendingRuntimeRequest?.kind === 'user_input') {
      const env = this.t3.environment?.environmentId;
      if (env) await openThread(env, thread.id);
      return;
    }
    if (!hasPendingApproval(thread)) return;
    await this.answer(control, thread, control.settings.decision ?? 'accept');
  }

  private async answer(control: Control<ApproveSettings>, thread: ThreadShell, decision: ApprovalDecision): Promise<void> {
    try {
      await this.t3.respond(thread, decision);
      control.local.sent = { decision: decision === 'decline' ? 'declined' : 'approved', until: Date.now() + SENT_MS };
      this.render(control);
      setTimeout(() => this.render(control), SENT_MS + 50);
    } catch {
      this.flash(control, false);
    }
  }

  protected override onRemoved(control: Control<ApproveSettings>): void {
    clearTimeout(control.local.holdTimer as ReturnType<typeof setTimeout> | undefined);
  }
}

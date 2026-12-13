import streamDeck from '@elgato/streamdeck';

import { DictationKeys, dictationShortcut } from '../keys';
import { openThread } from '../launch';
import { renderDictate } from '../render';
import { type Control, T3Action, type ThreadSettings } from './base';

export type PushToTalkSettings = ThreadSettings & {
  /** `hold` (default): talk while held. `toggle`: tap to start, tap to stop. */
  mode?: 'hold' | 'toggle';
};

/** t3code's "auto" voice mode treats a press held this long as push-to-talk. */
const HOLD_THRESHOLD_MS = 300;
const NAVIGATE_MS = 700;

/**
 * Push-to-talk into the T3 Code composer: brings the app forward and holds its
 * dictation shortcut (default Ctrl/Cmd+Shift+D) while the key is held. With a
 * thread selected it opens that thread first. Works without the server
 * connection — it only needs the desktop app.
 */
export class PushToTalk extends T3Action<PushToTalkSettings> {
  override readonly manifestId = 'com.petter.turnkey.dictate';
  protected override readonly requiresConnection = false;
  private readonly keys = new DictationKeys();
  private shortcut = 'mod+shift+d';

  override onWillAppear(ev: Parameters<T3Action<PushToTalkSettings>['onWillAppear']>[0]): void {
    super.onWillAppear(ev);
    this.keys.warmUp();
    void dictationShortcut().then((s) => {
      this.shortcut = s;
      this.renderAll();
    });
  }

  protected override draw(control: Control<PushToTalkSettings>): string {
    if (control.local.error) return renderDictate({ kind: 'error', message: String(control.local.error) });
    if (control.local.listening) return renderDictate({ kind: 'listening' });
    return renderDictate({ kind: 'idle', hint: control.settings.mode === 'toggle' ? 'Tap to talk' : 'Hold to talk' });
  }

  protected override async onPress(control: Control<PushToTalkSettings>): Promise<void> {
    // Key-up can arrive while we're still focusing the app; it waits on this.
    const pressing = this.press(control);
    control.local.pressing = pressing;
    await pressing;
  }

  private async press(control: Control<PushToTalkSettings>): Promise<void> {
    control.local.error = undefined;
    const toggle = control.settings.mode === 'toggle';
    try {
      const threadId = control.settings.thread;
      const env = this.t3.environment?.environmentId;
      if (threadId && threadId !== 'auto' && env && !control.local.listening) {
        await openThread(env, threadId);
        await new Promise((r) => setTimeout(r, NAVIGATE_MS));
      }
      if (toggle) {
        // A quick tap in t3code's auto mode toggles dictation on or off.
        await this.keys.tap(this.shortcut);
        control.local.listening = !control.local.listening;
      } else {
        await this.keys.press(this.shortcut);
        control.local.pressedAt = Date.now();
        control.local.listening = true;
      }
    } catch (error) {
      streamDeck.logger.error('push-to-talk failed', error);
      if (error instanceof Error && error.message === 'Allow access') {
        streamDeck.logger.warn(
          'macOS blocked the keystroke. Allow Stream Deck under System Settings → Privacy & Security → Accessibility, and under Automation → System Events.'
        );
      }
      control.local.error = error instanceof Error ? fitMessage(error.message) : 'Failed';
      control.local.listening = false;
      setTimeout(() => {
        control.local.error = undefined;
        this.render(control);
      }, 3000);
      throw error;
    } finally {
      this.render(control);
    }
  }

  protected override async onRelease(control: Control<PushToTalkSettings>): Promise<void> {
    await (control.local.pressing as Promise<void> | undefined)?.catch(() => undefined);
    if (control.settings.mode === 'toggle' || !control.local.listening) return;
    // Keep the chord down long enough that t3code reads it as hold-to-talk,
    // so releasing stops dictation instead of leaving it toggled on.
    const held = Date.now() - ((control.local.pressedAt as number | undefined) ?? 0);
    if (held < HOLD_THRESHOLD_MS + 50) await new Promise((r) => setTimeout(r, HOLD_THRESHOLD_MS + 50 - held));
    try {
      await this.keys.release(this.shortcut);
    } finally {
      control.local.listening = false;
      this.render(control);
    }
  }
}

function fitMessage(message: string): string {
  if (/not found/i.test(message)) return 'App not found';
  return message.length > 18 ? 'Failed' : message;
}

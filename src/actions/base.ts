import streamDeck, {
  type DialAction,
  type DialDownEvent,
  type DialRotateEvent,
  type DidReceiveSettingsEvent,

  type KeyAction,
  type KeyDownEvent,
  type KeyUpEvent,
  type SendToPluginEvent,
  SingletonAction,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from '@elgato/streamdeck';

import { focusApp } from '../launch';
import { renderConnection } from '../render';
import { isListed, STATE_LABEL, threadState } from '../status';
import type { T3Client } from '../t3/client';
import type { ThreadShell } from '../t3/types';

/** Settings shape Stream Deck accepts (the SDK's JsonObject, which it doesn't re-export). */
export type JsonObject = Parameters<typeof streamDeck.settings.setGlobalSettings>[0];

export type ThreadSettings = {
  /** A thread id, or `auto` (default) to follow the most urgent thread. */
  thread?: string;
};

export type Control<S extends JsonObject> = {
  action: KeyAction<S> | DialAction<S>;
  settings: S;
  lastImage: string;
  /** Free-form per-control state for subclasses. */
  local: Record<string, unknown>;
};

/** Messages from the property inspector (shared by every action). */
type InspectorRequest =
  | { type: 'getThreads' }
  | { type: 'getConnection' }
  | { type: 'pair'; code?: string }
  | { type: 'unpair' }
  | { type: 'getProviders' };

/**
 * Shared plumbing: tracks visible keys/dials, re-renders them when t3code
 * state changes (skipping unchanged images), shows connection screens, and
 * answers the property inspector's thread / pairing requests.
 */
export abstract class T3Action<S extends JsonObject & ThreadSettings> extends SingletonAction<S> {
  protected readonly controls = new Map<string, Control<S>>();
  private ticker?: ReturnType<typeof setInterval>;
  /** Re-render once a second while visible (for elapsed timers / countdowns). */
  protected readonly ticks: boolean = false;

  constructor(protected readonly t3: T3Client) {
    super();
    t3.on('change', () => this.renderAll());
  }

  /** Draws the connected-state image for a control. */
  protected abstract draw(control: Control<S>): string;

  /** Key press while connected. */
  protected onPress(_control: Control<S>): Promise<void> | void {}

  /** Key release while connected. */
  protected onRelease(_control: Control<S>): Promise<void> | void {}

  protected onRotate(_control: Control<S>, _ticks: number): void {}

  /** Called when a control appears or its settings change. */
  protected onSettings(_control: Control<S>): void {}

  protected onRemoved(_control: Control<S>): void {}

  // ---- Helpers ----------------------------------------------------------

  protected thread(id: string | undefined): ThreadShell | undefined {
    return id ? this.t3.threads.get(id) : undefined;
  }

  protected projectTitle(thread: ThreadShell): string | undefined {
    return this.t3.projects.get(thread.projectId)?.title;
  }

  protected render(control: Control<S>): void {
    const image = this.connectionImage() ?? this.safeDraw(control);
    if (image === control.lastImage) return;
    control.lastImage = image;
    if (control.action.isDial()) void control.action.setFeedback({ canvas: image });
    else void control.action.setImage(image);
  }

  protected renderAll(): void {
    for (const control of this.controls.values()) this.render(control);
  }

  /** Shows the SDK's ✓ / ⚠ overlay on a key. */
  protected flash(control: Control<S>, ok: boolean): void {
    if (control.action.isKey()) void (ok ? control.action.showOk() : control.action.showAlert());
    else if (!ok) void control.action.showAlert();
  }

  private safeDraw(control: Control<S>): string {
    try {
      return this.draw(control);
    } catch (error) {
      streamDeck.logger.error(`render failed for ${this.manifestId}`, error);
      return renderConnection({ kind: 'offline', message: 'Render error' });
    }
  }

  /** False for actions that work without the server (push-to-talk). */
  protected readonly requiresConnection: boolean = true;

  private connectionImage(): string | undefined {
    if (!this.requiresConnection) return undefined;
    const c = this.t3.connection;
    if (c.kind === 'connected') return this.t3.synced ? undefined : renderConnection({ kind: 'connecting' });
    return renderConnection(c);
  }

  /** Press while not connected: pair, retry, or bring the app up. */
  private async pressDisconnected(control: Control<S>): Promise<void> {
    const c = this.t3.connection;
    if (c.kind === 'unpaired') {
      try {
        await this.t3.pair();
      } catch {
        this.flash(control, false);
      }
    } else if (c.kind === 'offline') {
      await focusApp();
      this.t3.retryNow();
    }
  }

  // ---- Stream Deck events -------------------------------------------------

  override onWillAppear(ev: WillAppearEvent<S>): void {
    if (!ev.action.isKey() && !ev.action.isDial()) return;
    const control: Control<S> = { action: ev.action, settings: ev.payload.settings, lastImage: '', local: {} };
    this.controls.set(ev.action.id, control);
    if (ev.action.isKey()) void ev.action.setTitle('');
    this.onSettings(control);
    this.render(control);
    if (this.ticks && !this.ticker) this.ticker = setInterval(() => this.renderAll(), 1000);
  }

  override onWillDisappear(ev: WillDisappearEvent<S>): void {
    const control = this.controls.get(ev.action.id);
    if (control) this.onRemoved(control);
    this.controls.delete(ev.action.id);
    if (this.controls.size === 0 && this.ticker) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  override onDidReceiveSettings(ev: DidReceiveSettingsEvent<S>): void {
    const control = this.controls.get(ev.action.id);
    if (!control) return;
    control.settings = ev.payload.settings;
    control.lastImage = '';
    this.onSettings(control);
    this.render(control);
  }

  override async onKeyDown(ev: KeyDownEvent<S>): Promise<void> {
    const control = this.controls.get(ev.action.id);
    if (!control) return;
    if (this.requiresConnection && !this.t3.isConnected) {
      control.local.pressedDisconnected = true;
      await this.pressDisconnected(control);
      return;
    }
    control.local.pressedDisconnected = false;
    try {
      await this.onPress(control);
    } catch (error) {
      streamDeck.logger.error(`${this.manifestId} press failed`, error);
      this.flash(control, false);
    }
  }

  override async onKeyUp(ev: KeyUpEvent<S>): Promise<void> {
    const control = this.controls.get(ev.action.id);
    if (!control || control.local.pressedDisconnected) return;
    try {
      await this.onRelease(control);
    } catch (error) {
      streamDeck.logger.error(`${this.manifestId} release failed`, error);
      this.flash(control, false);
    }
  }

  override async onDialDown(ev: DialDownEvent<S>): Promise<void> {
    await this.onKeyDown(ev as unknown as KeyDownEvent<S>);
    await this.onKeyUp(ev as unknown as KeyUpEvent<S>);
  }

  override async onTouchTap(ev: TouchTapEvent<S>): Promise<void> {
    await this.onDialDown(ev as unknown as DialDownEvent<S>);
  }

  override onDialRotate(ev: DialRotateEvent<S>): void {
    const control = this.controls.get(ev.action.id);
    if (control && this.t3.isConnected) this.onRotate(control, ev.payload.ticks);
  }

  override async onSendToPlugin(ev: SendToPluginEvent<InspectorRequest, S>): Promise<void> {
    const request = ev.payload;
    if (!request || typeof request !== 'object' || !('type' in request)) return;
    try {
      switch (request.type) {
        case 'pair':
          await this.t3.pair(request.code);
          break;
        case 'unpair':
          await this.t3.unpair();
          break;
        case 'getThreads':
          await streamDeck.ui.sendToPropertyInspector({ type: 'threads', threads: this.threadOptions() });
          break;
        case 'getProviders':
          await streamDeck.ui.sendToPropertyInspector({
            type: 'providers',
            providers: this.t3.providers
              .filter((p) => p.usageLimits?.windows?.length)
              .map((p) => ({
                id: p.instanceId,
                name: p.displayName ?? p.driver,
                windows: p.usageLimits!.windows.map((w) => ({ id: w.id, label: w.label, kind: w.kind })),
              })),
          });
          break;
      }
      await this.sendConnection();
    } catch (error) {
      await streamDeck.ui.sendToPropertyInspector({
        type: 'error',
        request: request.type,
        message: error instanceof Error ? error.message : String(error),
      });
      await this.sendConnection();
    }
  }

  private async sendConnection(): Promise<void> {
    await streamDeck.ui.sendToPropertyInspector({
      type: 'connection',
      connection: this.t3.connection,
      origin: this.t3.origin,
      environment: this.t3.environment?.label ?? null,
    });
  }

  private threadOptions() {
    return [...this.t3.threads.values()]
      .filter(isListed)
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, 60)
      .map((t) => ({
        id: t.id,
        title: t.title,
        project: this.projectTitle(t) ?? '',
        state: STATE_LABEL[threadState(t)],
      }));
  }
}

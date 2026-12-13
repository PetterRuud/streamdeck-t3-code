import { renderDialBars, renderGauge, renderGaugeMessage } from '../render';
import { formatCountdown, pickWindows } from '../status';
import type { ServerProvider, UsageWindow } from '../t3/types';
import { type Control, type JsonObject, T3Action } from './base';

export type UsageSettings = JsonObject & {
  /** Provider instance id (e.g. `claudeAgent`, `codex`); default: first with limits. */
  provider?: string;
  /** Window kind or id to show (`session`, `weekly`, …) or `all` to cycle. */
  window?: string;
};

/**
 * Provider rate limits ("tokens remaining"): how much of the session / weekly
 * window is left and when it resets. Press (or turn the dial) to cycle windows.
 */
export class UsageLimits extends T3Action<UsageSettings> {
  override readonly manifestId = 'com.petter.turnkey.usage';
  protected override readonly ticks = true;

  private provider(settings: UsageSettings): ServerProvider | undefined {
    const withLimits = this.t3.providers.filter((p) => p.usageLimits?.windows?.length);
    if (settings.provider) return this.t3.providers.find((p) => p.instanceId === settings.provider);
    return withLimits.find((p) => p.instanceId === 'claudeAgent') ?? withLimits[0];
  }

  private windows(control: Control<UsageSettings>): UsageWindow[] {
    return pickWindows(this.provider(control.settings)?.usageLimits?.windows ?? [], control.settings.window ?? 'all');
  }

  protected override draw(control: Control<UsageSettings>): string {
    const provider = this.provider(control.settings);
    const name = provider ? providerName(provider) : 'Usage';
    const windows = this.windows(control);

    if (control.action.isDial()) {
      return renderDialBars(
        name,
        windows.map((w) => ({ label: w.label, remainingPercent: 100 - w.usedPercent, detail: formatCountdown(w.resetsAt) })),
        provider ? (provider.usageLimits?.unavailable ? 'Limits unavailable' : undefined) : 'No provider limits'
      );
    }

    if (!provider) return renderGaugeMessage(name, 'No provider limits');
    if (!windows.length) return renderGaugeMessage(name, provider.usageLimits?.unavailable ? 'Unavailable' : 'No data yet');
    const offset = (control.local.offset as number | undefined) ?? 0;
    const w = windows[offset % windows.length];
    const reset = formatCountdown(w.resetsAt);
    return renderGauge({
      title: `${name} · ${w.label}`,
      remainingPercent: 100 - w.usedPercent,
      detail: reset ? `resets ${reset}` : undefined,
    });
  }

  protected override async onPress(control: Control<UsageSettings>): Promise<void> {
    if (control.action.isDial()) {
      // Dial press: ask t3code to re-probe the limits.
      await this.t3.refreshProviders(this.provider(control.settings)?.instanceId);
      return;
    }
    control.local.offset = ((control.local.offset as number | undefined) ?? 0) + 1;
    this.render(control);
  }

  protected override onRotate(control: Control<UsageSettings>, ticks: number): void {
    // Rotate through providers that report limits.
    const providers = this.t3.providers.filter((p) => p.usageLimits?.windows?.length);
    if (!providers.length) return;
    const current = providers.findIndex((p) => p.instanceId === this.provider(control.settings)?.instanceId);
    const next = providers[(((current + ticks) % providers.length) + providers.length) % providers.length];
    control.settings = { ...control.settings, provider: next.instanceId };
    void control.action.setSettings(control.settings);
    this.render(control);
  }
}

function providerName(provider: ServerProvider): string {
  if (provider.displayName) return provider.displayName;
  const known: Record<string, string> = { claudeAgent: 'Claude', codex: 'Codex', cursor: 'Cursor', grok: 'Grok' };
  return known[provider.driver] ?? provider.driver;
}

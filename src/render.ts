import { type ThreadState, remainingLevel } from './status';

/**
 * Draws 144×144 key images and the 200×100 dial canvas as SVG data URLs.
 * Views are plain data so every screen is unit-testable.
 */

const SIZE = 144;
const FONT = 'Arial, Helvetica, sans-serif';
const BACKGROUND = '#111418';
const MUTED = '#8A9099';

export const STATE_COLOURS: Record<ThreadState, string> = {
  approval: '#F5A524',
  input: '#8B8CF8',
  working: '#38BDF8',
  connecting: '#38BDF8',
  waiting: '#9AA3AE',
  failed: '#F87171',
  completed: '#34D399',
  idle: '#5B636E',
};

const LEVEL_COLOURS = { ok: '#34D399', low: '#F5A524', critical: '#F87171' } as const;

export function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Truncates to `max` characters with an ellipsis. */
export function fit(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Splits text into at most `lines` lines of ~`width` chars, ellipsising the last. */
export function wrap(text: string, width: number, lines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= width) {
      current = next;
      continue;
    }
    if (current) out.push(current);
    current = word;
    if (out.length === lines - 1) {
      current = words.slice(i).join(' ');
      break;
    }
  }
  if (current) out.push(current);
  return out.slice(0, lines).map((line, i, all) => (i === all.length - 1 ? fit(line, width) : line));
}

function svg(body: string, background = BACKGROUND): string {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><rect width="${SIZE}" height="${SIZE}" fill="${background}"/>${body}</svg>`;
  return `data:image/svg+xml;charset=utf8,${encodeURIComponent(doc)}`;
}

type TextOptions = { fill?: string; weight?: string; anchor?: string; opacity?: number };

function text(x: number, y: number, content: string, size: number, options: TextOptions = {}): string {
  const { fill = '#FFFFFF', weight = 'bold', anchor = 'middle', opacity } = options;
  const op = opacity === undefined ? '' : ` fill-opacity="${opacity}"`;
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${op} text-anchor="${anchor}">${escape(content)}</text>`;
}

function header(title: string | undefined): string {
  if (!title) return '';
  return wrap(title, 17, 2)
    .map((line, i) => text(72, 22 + i * 16, line, 14, { weight: 'normal', fill: '#D7DBE0' }))
    .join('');
}

function footer(content: string | undefined, fill = MUTED): string {
  return content ? text(72, 132, fit(content, 18), 14, { weight: 'normal', fill }) : '';
}

/** Arc gauge filled to `percent` (0–100), centred in the key. */
function ring(percent: number, colour: string, cy = 78, r = 40): string {
  const circumference = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, percent)) / 100) * circumference;
  return (
    `<circle cx="72" cy="${cy}" r="${r}" fill="none" stroke="#262B33" stroke-width="10"/>` +
    `<circle cx="72" cy="${cy}" r="${r}" fill="none" stroke="${colour}" stroke-width="10" stroke-linecap="round" ` +
    `stroke-dasharray="${dash.toFixed(1)} ${circumference.toFixed(1)}" transform="rotate(-90 72 ${cy})"/>`
  );
}

// ---- Connection screens (shared by every action) ---------------------------

/**
 * The Turnkey logo: a key, drawn on a 24×24 grid. Shared by the keys, the
 * category icon and the plugin/Marketplace icons (scripts/assets.ts).
 */
export function keyGlyph(stroke = '#FFFFFF', bow = stroke): string {
  return (
    `<circle cx="7" cy="12" r="4.6" fill="none" stroke="${bow}" stroke-width="2"/>` +
    `<circle cx="7" cy="12" r="1.5" fill="${bow}"/>` +
    `<path d="M11.6 12 H21.4 M17.6 12 V15.6 M21.4 12 V15" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

/** The key logo, centred at (72, y), `size` px wide. */
function logo(y: number, size: number, colour: string): string {
  const scale = size / 24;
  return `<g transform="translate(${72 - size / 2} ${y - size / 2}) scale(${scale})">${keyGlyph(colour)}</g>`;
}

export type ConnectionView =
  | { kind: 'offline'; message?: string }
  | { kind: 'unpaired'; message?: string }
  | { kind: 'pairing' }
  | { kind: 'connecting' };

export function renderConnection(view: ConnectionView): string {
  const mark = logo(46, 52, '#FFFFFF');
  switch (view.kind) {
    case 'pairing':
      return svg(mark + text(72, 88, 'Pairing…', 18, { fill: STATE_COLOURS.working }));
    case 'connecting':
      return svg(mark + text(72, 88, 'Connecting', 17, { fill: MUTED }));
    case 'unpaired':
      return svg(
        mark +
          text(72, 86, 'Press to pair', 17, { fill: STATE_COLOURS.approval }) +
          (view.message ? footer(view.message) : footer('with T3 Code'))
      );
    case 'offline':
      return svg(mark + text(72, 88, 'Offline', 20, { fill: STATE_COLOURS.failed }) + footer('Open T3 Code'));
  }
}

// ---- Thread status ----------------------------------------------------------

export type StatusView = {
  title?: string;
  state: ThreadState;
  label: string;
  /** e.g. elapsed time, or "+2 working" in auto mode. */
  detail?: string;
  /** Small count badge (auto mode: threads needing attention). */
  badge?: number;
};

export function renderStatus(view: StatusView): string {
  const colour = STATE_COLOURS[view.state];
  const active = view.state === 'working' || view.state === 'connecting';
  const dot =
    `<circle cx="72" cy="70" r="13" fill="${colour}"${view.state === 'idle' ? ' fill-opacity="0.5"' : ''}/>` +
    (active ? `<circle cx="72" cy="70" r="20" fill="none" stroke="${colour}" stroke-width="3" stroke-opacity="0.45"/>` : '');
  const badge =
    view.badge && view.badge > 1
      ? `<circle cx="118" cy="58" r="13" fill="${STATE_COLOURS.approval}"/>` +
        text(118, 64, String(Math.min(view.badge, 99)), 15, { fill: '#111111' })
      : '';
  return svg(
    header(view.title) + dot + badge + text(72, 112, view.label, 20, { fill: colour }) + footer(view.detail)
  );
}

export function renderNoThread(message = 'No threads'): string {
  return svg(logo(62, 48, '#3A414B') + text(72, 96, message, 16, { fill: MUTED, weight: 'normal' }));
}

// ---- Approve ------------------------------------------------------------------

export type ApproveView =
  | { kind: 'none' }
  | { kind: 'pending'; title: string; request: string; count: number; hint: string }
  | { kind: 'input'; title: string }
  | { kind: 'sent'; decision: 'approved' | 'declined' };

export function renderApprove(view: ApproveView): string {
  switch (view.kind) {
    case 'none':
      return svg(
        `<path d="M50 74 l14 14 l30 -32" fill="none" stroke="#3A414B" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>` +
          footer('Nothing pending')
      );
    case 'sent':
      return svg(
        text(72, 84, view.decision === 'approved' ? 'Approved' : 'Declined', 22, {
          fill: view.decision === 'approved' ? STATE_COLOURS.completed : STATE_COLOURS.failed,
        })
      );
    case 'input':
      return svg(
        header(view.title) +
          text(72, 84, 'Question', 22, { fill: STATE_COLOURS.input }) +
          footer('Press to open')
      );
    case 'pending':
      return svg(
        `<rect x="0" y="0" width="${SIZE}" height="6" fill="${STATE_COLOURS.approval}"/>` +
          header(view.title) +
          text(72, 80, 'APPROVE', 24, { fill: STATE_COLOURS.approval }) +
          text(72, 102, fit(view.request, 18), 14, { weight: 'normal', fill: '#D7DBE0' }) +
          footer(view.count > 1 ? `${view.count} waiting` : view.hint)
      );
  }
}

// ---- Stop ---------------------------------------------------------------------

export type StopView =
  | { kind: 'idle' }
  | { kind: 'running'; title: string; elapsed?: string; count: number }
  | { kind: 'stopping' };

export function renderStop(view: StopView): string {
  if (view.kind === 'idle') {
    return svg(`<rect x="50" y="46" width="44" height="44" rx="8" fill="#2A2F36"/>` + footer('Nothing running'));
  }
  if (view.kind === 'stopping') {
    return svg(`<rect x="50" y="40" width="44" height="44" rx="8" fill="${STATE_COLOURS.failed}" fill-opacity="0.5"/>` + text(72, 116, 'Stopping…', 18, { fill: MUTED }));
  }
  return svg(
    header(view.title) +
      `<rect x="54" y="48" width="36" height="36" rx="6" fill="${STATE_COLOURS.failed}"/>` +
      text(72, 108, 'STOP', 20, { fill: STATE_COLOURS.failed }) +
      footer(view.count > 1 ? `${view.elapsed ?? ''} · ${view.count} running`.replace(/^ · /, '') : view.elapsed)
  );
}

// ---- Gauges (usage limits, context window) ------------------------------------

export type GaugeView = {
  /** Top line, e.g. "Claude · Session" or a thread title. */
  title: string;
  /** Percent of the budget still available. */
  remainingPercent: number;
  /** Bottom line, e.g. "resets 2h 14m" or "150k / 1M". */
  detail?: string;
};

export function renderGauge(view: GaugeView): string {
  const colour = LEVEL_COLOURS[remainingLevel(view.remainingPercent)];
  const pct = Math.round(view.remainingPercent);
  return svg(
    text(72, 20, fit(view.title, 18), 14, { weight: 'normal', fill: '#D7DBE0' }) +
      ring(view.remainingPercent, colour, 74, 38) +
      text(72, 80, `${pct}%`, pct === 100 ? 22 : 26) +
      text(72, 96, 'left', 11, { weight: 'normal', fill: MUTED }) +
      footer(view.detail)
  );
}

export function renderGaugeMessage(title: string, message: string): string {
  return svg(text(72, 20, fit(title, 18), 14, { weight: 'normal', fill: '#D7DBE0' }) + ring(0, MUTED, 74, 38) + text(72, 80, '—', 24, { fill: MUTED }) + footer(message));
}

// ---- Push to talk ---------------------------------------------------------------

export type DictateView = { kind: 'idle'; hint: string } | { kind: 'listening' } | { kind: 'error'; message: string };

export function renderDictate(view: DictateView): string {
  const live = view.kind === 'listening';
  const colour = live ? '#FFFFFF' : '#D7DBE0';
  const mic =
    `<rect x="58" y="28" width="28" height="48" rx="14" fill="${colour}"/>` +
    `<path d="M46 64 a26 26 0 0 0 52 0" fill="none" stroke="${colour}" stroke-width="6" stroke-linecap="round"/>` +
    `<line x1="72" y1="90" x2="72" y2="102" stroke="${colour}" stroke-width="6" stroke-linecap="round"/>`;
  if (view.kind === 'listening') return svg(mic + text(72, 128, 'Listening', 18), '#B3261E');
  if (view.kind === 'error') return svg(mic + footer(view.message, STATE_COLOURS.failed));
  return svg(mic + footer(view.hint));
}

// ---- Dial (Stream Deck +) -----------------------------------------------------

const DIAL_W = 200;
const DIAL_H = 100;

function dialSvg(body: string): string {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${DIAL_W}" height="${DIAL_H}" viewBox="0 0 ${DIAL_W} ${DIAL_H}"><rect width="${DIAL_W}" height="${DIAL_H}" fill="${BACKGROUND}"/>${body}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(doc, 'utf8').toString('base64')}`;
}

export type DialBar = { label: string; remainingPercent: number; detail?: string };

/** Up to three horizontal "remaining" bars with a heading. */
export function renderDialBars(heading: string, bars: DialBar[], message?: string): string {
  let body = text(8, 16, fit(heading, 26), 13, { anchor: 'start', fill: '#D7DBE0' });
  if (message || bars.length === 0) {
    return dialSvg(body + text(100, 60, fit(message ?? 'No data', 26), 14, { weight: 'normal', fill: MUTED }));
  }
  bars.slice(0, 3).forEach((bar, i) => {
    const y = 28 + i * 24;
    const colour = LEVEL_COLOURS[remainingLevel(bar.remainingPercent)];
    const width = Math.round((Math.max(0, Math.min(100, bar.remainingPercent)) / 100) * 184);
    body +=
      text(8, y + 8, fit(bar.label, 14), 11, { anchor: 'start', weight: 'normal', fill: '#D7DBE0' }) +
      text(192, y + 8, `${Math.round(bar.remainingPercent)}%${bar.detail ? ` · ${bar.detail}` : ''}`, 11, {
        anchor: 'end',
        weight: 'normal',
        fill: MUTED,
      }) +
      `<rect x="8" y="${y + 12}" width="184" height="6" rx="3" fill="#262B33"/>` +
      `<rect x="8" y="${y + 12}" width="${width}" height="6" rx="3" fill="${colour}"/>`;
  });
  return dialSvg(body);
}

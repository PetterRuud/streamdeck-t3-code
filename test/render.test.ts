import { describe, expect, it } from 'vitest';

import {
  renderApprove,
  renderConnection,
  renderDialBars,
  renderDictate,
  renderGauge,
  renderStatus,
  renderStop,
  wrap,
} from '../src/render';

function decode(url: string): string {
  const prefix = 'data:image/svg+xml;charset=utf8,';
  expect(url.startsWith(prefix)).toBe(true);
  return decodeURIComponent(url.slice(prefix.length));
}

describe('wrap', () => {
  it('wraps into lines and ellipsises the last', () => {
    expect(wrap('Repo cleanup: unused files, rf-probe', 17, 2)).toEqual(['Repo cleanup:', 'unused files, rf…']);
    expect(wrap('Short', 17, 2)).toEqual(['Short']);
  });
});

describe('renderStatus', () => {
  it('draws title, state label and detail', () => {
    const svg = decode(renderStatus({ title: 'Fix <bug> & ship', state: 'working', label: 'Working', detail: '3:07' }));
    expect(svg).toContain('width="144"');
    expect(svg).toContain('Fix &lt;bug&gt; &amp; ship');
    expect(svg).toContain('>Working<');
    expect(svg).toContain('>3:07<');
  });

  it('badges how many threads need attention', () => {
    expect(decode(renderStatus({ state: 'approval', label: 'Approve', badge: 3 }))).toContain('>3<');
    expect(decode(renderStatus({ state: 'approval', label: 'Approve', badge: 1 }))).not.toContain('cx="118"');
  });
});

describe('renderApprove', () => {
  it('shows the pending request kind and hint', () => {
    const svg = decode(renderApprove({ kind: 'pending', title: 'Thread', request: 'Run command', count: 2, hint: 'hold: decline' }));
    expect(svg).toContain('APPROVE');
    expect(svg).toContain('Run command');
    expect(svg).toContain('2 waiting');
  });

  it('has an idle state', () => {
    expect(decode(renderApprove({ kind: 'none' }))).toContain('Nothing pending');
  });
});

describe('renderStop', () => {
  it('is red only while running', () => {
    expect(decode(renderStop({ kind: 'running', title: 'T', elapsed: '42s', count: 1 }))).toContain('STOP');
    expect(decode(renderStop({ kind: 'idle' }))).toContain('Nothing running');
  });
});

describe('renderGauge', () => {
  it('shows remaining percent and colours by level', () => {
    const ok = decode(renderGauge({ title: 'Claude · Session', remainingPercent: 76, detail: 'resets 2h 14m' }));
    expect(ok).toContain('>76%<');
    expect(ok).toContain('#34D399');
    expect(ok).toContain('resets 2h 14m');
    expect(decode(renderGauge({ title: 'x', remainingPercent: 5 }))).toContain('#F87171');
  });
});

describe('renderConnection / renderDictate', () => {
  it('prompts to pair', () => {
    expect(decode(renderConnection({ kind: 'unpaired' }))).toContain('Press to pair');
    expect(decode(renderConnection({ kind: 'offline' }))).toContain('Offline');
  });

  it('turns red while listening', () => {
    expect(decode(renderDictate({ kind: 'listening' }))).toContain('#B3261E');
    expect(decode(renderDictate({ kind: 'idle', hint: 'Hold to talk' }))).toContain('Hold to talk');
  });
});

describe('renderDialBars', () => {
  it('draws a 200×100 base64 canvas', () => {
    const url = renderDialBars('Claude', [{ label: 'Session', remainingPercent: 76, detail: '2h' }]);
    expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const svg = Buffer.from(url.split(',')[1], 'base64').toString('utf8');
    expect(svg).toContain('width="200"');
    expect(svg).toContain('76% · 2h');
  });
});

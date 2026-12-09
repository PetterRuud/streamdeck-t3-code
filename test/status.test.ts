import { describe, expect, it } from 'vitest';

import {
  contextView,
  countStates,
  formatCountdown,
  formatElapsed,
  formatTokens,
  hasPendingApproval,
  isListed,
  isRunning,
  pickThread,
  pickWindows,
  remainingLevel,
  threadState,
} from '../src/status';
import type { ThreadShell, UsageWindow } from '../src/t3/types';

function thread(patch: Partial<ThreadShell> = {}): ThreadShell {
  return {
    id: 't1',
    projectId: 'p1',
    title: 'Thread',
    status: 'idle',
    activeRunId: null,
    pendingRuntimeRequest: null,
    updatedAt: '2026-11-16T10:00:00.000Z',
    ...patch,
  };
}

const request = (kind: NonNullable<ThreadShell['pendingRuntimeRequest']>['kind']) => ({
  id: 'r1',
  kind,
  createdAt: '2026-11-16T10:00:00.000Z',
});

describe('threadState', () => {
  it('puts approvals ahead of everything', () => {
    expect(threadState(thread({ status: 'running', pendingRuntimeRequest: request('command') }))).toBe('approval');
  });

  it('treats user_input as a question, not an approval', () => {
    const t = thread({ status: 'running', pendingRuntimeRequest: request('user_input') });
    expect(threadState(t)).toBe('input');
    expect(hasPendingApproval(t)).toBe(false);
  });

  it('never offers to approve auth_refresh or user-only requests', () => {
    expect(hasPendingApproval(thread({ pendingRuntimeRequest: request('auth_refresh') }))).toBe(false);
    expect(hasPendingApproval(thread({ pendingRuntimeRequest: { ...request('permission'), userOnly: true } }))).toBe(false);
  });

  it('prefers activityRunStatus over status', () => {
    expect(threadState(thread({ status: 'completed', activityRunStatus: 'running' }))).toBe('working');
    expect(threadState(thread({ status: 'running', activityRunStatus: 'starting' }))).toBe('connecting');
  });

  it('shows a run blocked on another thread as waiting', () => {
    expect(threadState(thread({ status: 'running', blockedOnThreadWait: true }))).toBe('waiting');
  });

  it('only reports done/failed until the thread is visited', () => {
    const done = { status: 'completed' as const, latestRunCompletedAt: '2026-11-16T10:05:00.000Z' };
    expect(threadState(thread({ ...done, lastVisitedAt: '2026-11-16T10:00:00.000Z' }))).toBe('completed');
    expect(threadState(thread({ ...done, lastVisitedAt: '2026-11-16T10:06:00.000Z' }))).toBe('idle');
    expect(threadState(thread({ ...done, status: 'failed' }))).toBe('failed');
  });
});

describe('isRunning / isListed', () => {
  it('counts an active run or live status as running', () => {
    expect(isRunning(thread({ activeRunId: 'run1' }))).toBe(true);
    expect(isRunning(thread({ status: 'queued' }))).toBe(true);
    expect(isRunning(thread({ status: 'completed' }))).toBe(false);
  });

  it('hides archived threads, subagents and side chats', () => {
    expect(isListed(thread())).toBe(true);
    expect(isListed(thread({ archivedAt: '2026-11-16T10:00:00.000Z' }))).toBe(false);
    expect(isListed(thread({ lineage: { parentThreadId: 'x', relationshipToParent: 'subagent' } }))).toBe(false);
    expect(isListed(thread({ lineage: { parentThreadId: 'x', relationshipToParent: 'fork', sideChat: true } }))).toBe(false);
    expect(isListed(thread({ lineage: { parentThreadId: 'x', relationshipToParent: 'fork' } }))).toBe(true);
  });
});

describe('pickThread', () => {
  const idle = thread({ id: 'idle', updatedAt: '2026-11-16T12:00:00.000Z' });
  const working = thread({ id: 'working', status: 'running', updatedAt: '2026-11-16T09:00:00.000Z' });
  const approval = thread({ id: 'approval', pendingRuntimeRequest: request('file-change'), updatedAt: '2026-11-16T08:00:00.000Z' });

  it('auto picks the most urgent listed thread', () => {
    expect(pickThread([idle, working, approval], 'auto')?.id).toBe('approval');
    expect(pickThread([idle, working], undefined)?.id).toBe('working');
  });

  it('breaks ties by recent activity', () => {
    const newer = thread({ id: 'newer', updatedAt: '2026-11-16T13:00:00.000Z' });
    expect(pickThread([idle, newer], 'auto')?.id).toBe('newer');
  });

  it('follows a fixed id even if it is idle', () => {
    expect(pickThread([idle, approval], 'idle')?.id).toBe('idle');
    expect(pickThread([idle], 'missing')).toBeUndefined();
  });

  it('applies the filter in auto mode', () => {
    expect(pickThread([idle, working], 'auto', (t) => t.id === 'idle')?.id).toBe('idle');
  });
});

describe('countStates', () => {
  it('counts listed threads by state', () => {
    const counts = countStates([
      thread({ id: 'a', status: 'running' }),
      thread({ id: 'b', status: 'running' }),
      thread({ id: 'c', pendingRuntimeRequest: request('command') }),
      thread({ id: 'd', status: 'running', archivedAt: '2026-11-16T10:00:00.000Z' }),
    ]);
    expect(counts.working).toBe(2);
    expect(counts.approval).toBe(1);
  });
});

describe('formatting', () => {
  const now = Date.parse('2026-11-16T10:00:00.000Z');

  it('formats tokens', () => {
    expect(formatTokens(150_326)).toBe('150k');
    expect(formatTokens(1_000_000)).toBe('1M');
    expect(formatTokens(1_250_000)).toBe('1.3M');
    expect(formatTokens(512)).toBe('512');
  });

  it('formats countdowns', () => {
    expect(formatCountdown('2026-11-16T10:47:00.000Z', now)).toBe('47m');
    expect(formatCountdown('2026-11-16T13:12:00.000Z', now)).toBe('3h 12m');
    expect(formatCountdown('2026-11-18T14:00:00.000Z', now)).toBe('2d 4h');
    expect(formatCountdown('2026-11-16T09:00:00.000Z', now)).toBe('now');
    expect(formatCountdown(undefined, now)).toBe('');
  });

  it('formats elapsed time', () => {
    expect(formatElapsed('2026-11-16T09:59:18.000Z', now)).toBe('42s');
    expect(formatElapsed('2026-11-16T09:56:53.000Z', now)).toBe('3:07');
    expect(formatElapsed('2026-11-16T08:55:00.000Z', now)).toBe('1h 05m');
    expect(formatElapsed(null, now)).toBe('');
  });
});

describe('contextView', () => {
  it('computes remaining percent', () => {
    expect(contextView({ usedTokens: 150_000, maxTokens: 1_000_000 })).toMatchObject({ usedPercent: 15, remainingPercent: 85 });
  });

  it('needs a max to say anything', () => {
    expect(contextView({ usedTokens: 10 })).toBeUndefined();
    expect(contextView(null)).toBeUndefined();
  });
});

describe('pickWindows / remainingLevel', () => {
  const windows: UsageWindow[] = [
    { id: 'session', kind: 'session', label: 'Session', usedPercent: 24 },
    { id: 'weekly', kind: 'weekly', label: 'Weekly', usedPercent: 37 },
    { id: 'weekly-fable', kind: 'weekly', label: 'Weekly · Fable', usedPercent: 2 },
  ];

  it('filters by kind or id, falling back to all', () => {
    expect(pickWindows(windows, 'session').map((w) => w.id)).toEqual(['session']);
    expect(pickWindows(windows, 'weekly')).toHaveLength(2);
    expect(pickWindows(windows, 'weekly-fable').map((w) => w.id)).toEqual(['weekly-fable']);
    expect(pickWindows(windows, 'monthly')).toHaveLength(3);
    expect(pickWindows(windows, 'all')).toHaveLength(3);
  });

  it('bands remaining percentages', () => {
    expect(remainingLevel(76)).toBe('ok');
    expect(remainingLevel(25)).toBe('low');
    expect(remainingLevel(5)).toBe('critical');
  });
});

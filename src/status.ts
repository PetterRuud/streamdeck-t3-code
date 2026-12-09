import type { ContextUsage, ThreadShell, UsageWindow } from './t3/types';

/**
 * Thread state as the t3code sidebar shows it. Mirrors `resolveThreadStatusPill`
 * in apps/web/src/components/Sidebar.logic.ts, minus guest requests and plan mode.
 */
export type ThreadState =
  | 'approval'
  | 'input'
  | 'working'
  | 'connecting'
  | 'waiting'
  | 'failed'
  | 'completed'
  | 'idle';

export const STATE_LABEL: Record<ThreadState, string> = {
  approval: 'Approve',
  input: 'Input',
  working: 'Working',
  connecting: 'Starting',
  waiting: 'Waiting',
  failed: 'Failed',
  completed: 'Done',
  idle: 'Idle',
};

/** Higher wins when several threads compete for one key. */
const PRIORITY: Record<ThreadState, number> = {
  approval: 7,
  input: 6,
  failed: 5,
  working: 4,
  connecting: 3,
  completed: 2,
  waiting: 1,
  idle: 0,
};

const NON_APPROVAL_KINDS = new Set(['user_input', 'auth_refresh']);

function time(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/** True when the thread has a pending request that Approve/Decline can answer. */
export function hasPendingApproval(thread: ThreadShell): boolean {
  const req = thread.pendingRuntimeRequest;
  return !!req && !NON_APPROVAL_KINDS.has(req.kind) && req.userOnly !== true;
}

/** Run status the sidebar uses: the live activity status beats the shell status. */
export function runtimeStatus(thread: ThreadShell): string {
  return thread.activityRunStatus ?? thread.status;
}

/** True while a turn is in flight (what Stop can stop). */
export function isRunning(thread: ThreadShell): boolean {
  const s = runtimeStatus(thread);
  return (
    !!thread.activeRunId ||
    s === 'running' ||
    s === 'waiting' ||
    s === 'starting' ||
    s === 'preparing' ||
    s === 'queued'
  );
}

export function threadState(thread: ThreadShell): ThreadState {
  const req = thread.pendingRuntimeRequest;
  if (req && hasPendingApproval(thread)) return 'approval';
  if (req?.kind === 'user_input') return 'input';

  const s = runtimeStatus(thread);
  if ((s === 'running' && thread.blockedOnThreadWait !== true) || s === 'waiting') return 'working';
  if (s === 'preparing' || s === 'starting' || s === 'queued') return 'connecting';
  if (s === 'running' || (thread.pendingBackgroundTasks?.length ?? 0) > 0) return 'waiting';

  const unseen = time(thread.latestRunCompletedAt) > time(thread.lastVisitedAt);
  if (thread.status === 'failed' && unseen) return 'failed';
  if (thread.status === 'completed' && unseen) return 'completed';
  return 'idle';
}

/** Threads a user would see in the sidebar: not archived, deleted, subagents or side chats. */
export function isListed(thread: ThreadShell): boolean {
  if (thread.archivedAt || thread.deletedAt) return false;
  const lineage = thread.lineage;
  return !lineage || (lineage.relationshipToParent !== 'subagent' && lineage.sideChat !== true);
}

function activity(thread: ThreadShell): number {
  return Math.max(
    time(thread.updatedAt),
    time(thread.latestRunStartedAt),
    time(thread.latestUserMessageAt),
    time(thread.pendingRuntimeRequest?.createdAt)
  );
}

/** Most urgent thread first; ties go to the most recently active. */
export function byUrgency(a: ThreadShell, b: ThreadShell): number {
  return PRIORITY[threadState(b)] - PRIORITY[threadState(a)] || activity(b) - activity(a);
}

/**
 * Which thread a key follows. A fixed id follows that thread; `auto` follows the
 * most urgent listed thread (approval > input > failed > working > …).
 */
export function pickThread(
  threads: Iterable<ThreadShell>,
  selection: string | undefined,
  filter: (t: ThreadShell) => boolean = () => true
): ThreadShell | undefined {
  const all = [...threads];
  if (selection && selection !== 'auto') return all.find((t) => t.id === selection);
  return all.filter((t) => isListed(t) && filter(t)).sort(byUrgency)[0];
}

export type StateCounts = Record<ThreadState, number>;

export function countStates(threads: Iterable<ThreadShell>): StateCounts {
  const counts = Object.fromEntries(Object.keys(PRIORITY).map((k) => [k, 0])) as StateCounts;
  for (const t of threads) if (isListed(t)) counts[threadState(t)] += 1;
  return counts;
}

export type ContextView = {
  usedTokens: number;
  maxTokens: number;
  usedPercent: number;
  remainingPercent: number;
};

/** Context window fill, like `deriveLatestContextWindowSnapshot` in client-runtime. */
export function contextView(usage: ContextUsage | null | undefined): ContextView | undefined {
  if (!usage || !usage.maxTokens || usage.maxTokens <= 0) return undefined;
  const usedPercent = Math.min(100, Math.max(0, (usage.usedTokens / usage.maxTokens) * 100));
  return {
    usedTokens: usage.usedTokens,
    maxTokens: usage.maxTokens,
    usedPercent,
    remainingPercent: 100 - usedPercent,
  };
}

/** 150326 → "150k", 1000000 → "1M". */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

/** Time until `iso`, compact: "47m", "3h 12m", "2d 4h". */
export function formatCountdown(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '';
  const ms = time(iso) - now;
  if (ms <= 0) return 'now';
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** Time since `iso`: "42s", "3:07", "1h 05m". */
export function formatElapsed(iso: string | null | undefined, now = Date.now()): string {
  const start = time(iso);
  if (!start) return '';
  const secs = Math.max(0, Math.floor((now - start) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}:${String(secs % 60).padStart(2, '0')}`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

/** Usage windows to show, picked by kind; `all` keeps every window. */
export function pickWindows(windows: UsageWindow[], kind: string | undefined): UsageWindow[] {
  if (!kind || kind === 'all') return windows;
  const matching = windows.filter((w) => w.kind === kind || w.id === kind);
  return matching.length ? matching : windows;
}

/** Colour band for a "remaining" percentage. */
export function remainingLevel(remainingPercent: number): 'ok' | 'low' | 'critical' {
  if (remainingPercent <= 10) return 'critical';
  if (remainingPercent <= 30) return 'low';
  return 'ok';
}

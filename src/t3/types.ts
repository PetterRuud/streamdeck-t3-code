/**
 * The slice of t3code's wire types this plugin reads. The source of truth is
 * `packages/contracts/src/orchestrationV2.ts` and `providerUsageLimits.ts` in
 * https://github.com/pingdotgg/t3code — only fields we use are listed, all as
 * they appear JSON-encoded on the socket.
 */

export type RunStatus =
  | 'preparing'
  | 'queued'
  | 'starting'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'interrupted'
  | 'failed'
  | 'cancelled'
  | 'rolled_back';

export type PendingRequestKind =
  | 'command'
  | 'file-read'
  | 'file-change'
  | 'mcp-elicitation'
  | 'permission'
  | 'dynamic_tool_call'
  | 'user_input'
  | 'auth_refresh';

export type PendingRuntimeRequest = {
  id: string;
  kind: PendingRequestKind;
  createdAt: string;
  blocking?: boolean;
  userOnly?: boolean;
};

export type PendingBackgroundTask = {
  holdsCompletion?: boolean;
};

export type ThreadShell = {
  id: string;
  projectId: string;
  title: string;
  status: 'idle' | RunStatus;
  activityRunStatus?: 'preparing' | 'starting' | 'running' | 'waiting' | null;
  activeRunId?: string | null;
  latestRunId?: string | null;
  latestRunStartedAt?: string | null;
  latestRunCompletedAt?: string | null;
  blockedOnThreadWait?: boolean;
  lastError?: string | null;
  usageLimitResetAt?: string | null;
  pendingRuntimeRequest?: PendingRuntimeRequest | null;
  pendingBackgroundTasks?: PendingBackgroundTask[];
  lastVisitedAt?: string | null;
  settledAt?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
  updatedAt?: string;
  latestUserMessageAt?: string | null;
  lineage?: {
    parentThreadId: string | null;
    relationshipToParent: 'fork' | 'subagent' | null;
    sideChat?: boolean;
  };
};

export type ProjectShell = {
  id: string;
  title: string;
  workspaceRoot?: string;
};

export type ShellSnapshot = {
  snapshotSequence: number;
  threads: ThreadShell[];
  archivedThreads: ThreadShell[];
  projects: ProjectShell[];
};

export type ShellStreamItem =
  | { kind: 'synchronized' }
  | { kind: 'snapshot-required' }
  | { kind: 'snapshot'; snapshot: ShellSnapshot; resolvedRepositoryIdentityRoots?: string[] }
  | { kind: 'project.updated'; sequence: number; project: ProjectShell }
  | { kind: 'project.removed'; sequence: number; projectId: string }
  | { kind: 'thread.updated'; sequence: number; location: 'active' | 'archive'; thread: ThreadShell }
  | { kind: 'thread.removed'; sequence: number; location: 'active' | 'archive'; threadId: string };

export type UsageWindow = {
  id: string;
  kind: 'session' | 'weekly' | 'monthly' | 'other';
  label: string;
  usedPercent: number;
  resetsAt?: string;
  windowDurationMins?: number;
};

export type UsageLimits = {
  checkedAt: string;
  windows: UsageWindow[];
  unavailable?: { reason: string };
};

export type ServerProvider = {
  instanceId: string;
  driver: string;
  displayName?: string;
  status: string;
  enabled?: boolean;
  usageLimits?: UsageLimits;
};

export type ServerConfigEvent =
  | { type: 'snapshot'; config: { providers: ServerProvider[] } }
  | { type: 'providerStatuses'; payload: { providers: ServerProvider[] } }
  | { type: string; [key: string]: unknown };

export type ContextUsage = {
  usedTokens: number;
  maxTokens?: number | null;
  autoCompactThreshold?: number;
};

export type ProviderThread = {
  id: string;
  contextUsage?: ContextUsage | null;
  updatedAt?: string;
  createdAt?: string;
};

export type ThreadStreamItem =
  | { kind: 'snapshot'; snapshotSequence: number; projection: { providerThreads?: ProviderThread[] } }
  | { kind: 'event'; sequence: number; event: { type: string; payload?: unknown } }
  | { kind: 'synchronized' };

export type ApprovalDecision = 'accept' | 'acceptForSession' | 'acceptAlways' | 'decline' | 'cancel';

export type EnvironmentDescriptor = {
  environmentId: string;
  label?: string;
  serverVersion?: string;
  capabilities?: { threadStop?: boolean; voiceTranscription?: boolean; [key: string]: unknown };
};

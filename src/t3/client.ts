import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

import {
  AuthError,
  createPairingCode,
  exchangePairingCode,
  readRuntime,
  socketUrl,
  type Token,
  websocketTicket,
} from './local';
import { RpcError, RpcSocket, type StreamHandle } from './rpc';
import type {
  ApprovalDecision,
  ContextUsage,
  EnvironmentDescriptor,
  ProjectShell,
  ProviderThread,
  ServerConfigEvent,
  ServerProvider,
  ShellStreamItem,
  ThreadShell,
  ThreadStreamItem,
} from './types';

export type Connection =
  | { kind: 'connecting' }
  | { kind: 'connected' }
  /** No usable token: the user has to pair (press a key or use the inspector). */
  | { kind: 'unpaired'; message?: string }
  | { kind: 'pairing' }
  /** t3code isn't running or refused the socket; we keep retrying. */
  | { kind: 'offline'; message: string };

/** Where the token lives; the plugin backs this with Stream Deck global settings. */
export type TokenStore = {
  load(): Promise<{ token?: Token; pairedBefore?: boolean }>;
  save(token: Token | undefined): Promise<void>;
};

type Logger = { info(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };

type ContextWatch = {
  refs: number;
  stream?: StreamHandle;
  providerThreads: Map<string, ProviderThread>;
};

const RETRY_MIN_MS = 2000;
const RETRY_MAX_MS = 30_000;

/**
 * Live view of the local t3code server. Emits `change` (coalesced) whenever
 * threads, providers, context usage or the connection change.
 */
export class T3Client extends EventEmitter {
  connection: Connection = { kind: 'connecting' };
  environment?: EnvironmentDescriptor;
  origin = '';
  readonly threads = new Map<string, ThreadShell>();
  readonly projects = new Map<string, ProjectShell>();
  providers: ServerProvider[] = [];
  /** True once the first shell snapshot has arrived on the current socket. */
  synced = false;

  private socket?: RpcSocket;
  private token?: Token;
  private retryMs = RETRY_MIN_MS;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private changeQueued = false;
  private contexts = new Map<string, ContextWatch>();
  private started = false;

  constructor(
    private readonly tokens: TokenStore,
    private readonly log: Logger
  ) {
    super();
    this.setMaxListeners(100);
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const saved = await this.tokens.load();
    this.token = saved.token;
    if (!this.token && !saved.pairedBefore) {
      // First run: pair silently through the t3 CLI so the keys just work.
      // After the user revokes the token we don't do this again on our own.
      try {
        await this.pair();
        return;
      } catch (error) {
        this.log.warn('auto-pairing failed', error);
        this.setConnection({ kind: 'unpaired', message: 'Press to pair' });
        return;
      }
    }
    if (!this.token) {
      this.setConnection({ kind: 'unpaired' });
      return;
    }
    void this.connect();
  }

  /** Pairs with t3code: with `code` from the user, or by minting one via the CLI. */
  async pair(code?: string): Promise<void> {
    this.setConnection({ kind: 'pairing' });
    try {
      const { origin } = await readRuntime();
      const pairingCode = code?.trim() || (await createPairingCode());
      this.token = await exchangePairingCode(origin, pairingCode);
      await this.tokens.save(this.token);
      this.log.info('paired with t3code');
    } catch (error) {
      this.setConnection({ kind: 'unpaired', message: (error as Error).message });
      throw error;
    }
    this.disconnect();
    void this.connect();
  }

  /** Forgets the token and closes the connection. */
  async unpair(): Promise<void> {
    this.token = undefined;
    await this.tokens.save(undefined);
    this.disconnect();
    this.setConnection({ kind: 'unpaired' });
  }

  /** Reconnect now (e.g. a key was pressed while offline). */
  retryNow(): void {
    if (this.connection.kind === 'offline' || this.connection.kind === 'connecting') {
      clearTimeout(this.retryTimer);
      this.retryMs = RETRY_MIN_MS;
      void this.connect();
    }
  }

  get isConnected(): boolean {
    return this.connection.kind === 'connected' && this.synced;
  }

  // ---- Commands -----------------------------------------------------------

  private async dispatch(command: Record<string, unknown>): Promise<void> {
    if (!this.socket?.isOpen) throw new RpcError('not connected to t3code');
    await this.socket.request('orchestration.dispatchCommand', { commandId: randomUUID(), ...command });
  }

  /** Stops the thread's current turn (and its delegated tasks, where supported). */
  async stopThread(thread: ThreadShell): Promise<void> {
    if (this.environment?.capabilities?.threadStop !== false) {
      await this.dispatch({ type: 'thread.stop', threadId: thread.id, reason: 'Stopped from Stream Deck' });
    } else if (thread.activeRunId) {
      await this.dispatch({ type: 'run.interrupt', threadId: thread.id, runId: thread.activeRunId, holdQueue: true });
    }
  }

  /** Answers the thread's pending approval request. */
  async respond(thread: ThreadShell, decision: ApprovalDecision): Promise<void> {
    const request = thread.pendingRuntimeRequest;
    if (!request) throw new Error('nothing to approve');
    await this.dispatch({ type: 'runtime-request.respond', threadId: thread.id, requestId: request.id, decision });
  }

  /** Sends a user message to a thread (queued after the current turn if one is running). */
  async sendMessage(thread: ThreadShell, text: string): Promise<void> {
    await this.dispatch({
      type: 'message.dispatch',
      threadId: thread.id,
      messageId: randomUUID(),
      text,
      attachments: [],
      createdBy: 'user',
      creationSource: 'web',
      dispatchMode: thread.activeRunId ? { type: 'queue_after_active' } : { type: 'start_immediately' },
    });
  }

  /** Asks t3code to re-probe provider status and usage limits. */
  async refreshProviders(instanceId?: string): Promise<void> {
    if (!this.socket?.isOpen) throw new RpcError('not connected to t3code');
    await this.socket.request('server.refreshProviders', instanceId ? { instanceId } : {}, 30_000);
  }

  // ---- Context window -----------------------------------------------------

  /** Starts following a thread's context-window usage; call the returned function to stop. */
  watchContext(threadId: string): () => void {
    let watch = this.contexts.get(threadId);
    if (!watch) {
      watch = { refs: 0, providerThreads: new Map() };
      this.contexts.set(threadId, watch);
      this.openContextStream(threadId, watch);
    }
    watch.refs += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      watch.refs -= 1;
      if (watch.refs <= 0) {
        watch.stream?.cancel();
        this.contexts.delete(threadId);
      }
    };
  }

  /** Latest context usage for a watched thread: the most recently updated provider thread. */
  contextUsage(threadId: string): ContextUsage | undefined {
    const watch = this.contexts.get(threadId);
    if (!watch) return undefined;
    let best: ProviderThread | undefined;
    for (const pt of watch.providerThreads.values()) {
      if (!pt.contextUsage) continue;
      if (!best || (pt.updatedAt ?? '') > (best.updatedAt ?? '')) best = pt;
    }
    return best?.contextUsage ?? undefined;
  }

  private openContextStream(threadId: string, watch: ContextWatch): void {
    if (!this.socket?.isOpen) return;
    watch.stream = this.socket.stream<ThreadStreamItem>('orchestration.subscribeThread', { threadId }, (item) => {
      if (item.kind === 'snapshot') {
        watch.providerThreads.clear();
        for (const pt of item.projection.providerThreads ?? []) watch.providerThreads.set(pt.id, pt);
        this.changed();
      } else if (item.kind === 'event' && item.event.type === 'provider-thread.updated') {
        const pt = item.event.payload as ProviderThread;
        watch.providerThreads.set(pt.id, pt);
        this.changed();
      }
    });
    watch.stream.done.catch((error) => this.log.warn(`context stream for ${threadId} ended`, (error as Error).message));
  }

  // ---- Connection ---------------------------------------------------------

  private async connect(): Promise<void> {
    clearTimeout(this.retryTimer);
    if (!this.token) {
      this.setConnection({ kind: 'unpaired' });
      return;
    }
    if (this.connection.kind !== 'offline') this.setConnection({ kind: 'connecting' });
    try {
      const { origin } = await readRuntime();
      this.origin = origin;
      this.environment = await fetch(`${origin}/.well-known/t3/environment`, { signal: AbortSignal.timeout(5000) }).then(
        (r) => r.json() as Promise<EnvironmentDescriptor>
      );
      const ticket = await websocketTicket(origin, this.token.accessToken);
      const socket = await RpcSocket.connect(socketUrl(origin, ticket));
      this.socket = socket;
      this.synced = false;
      socket.onClose((reason) => this.onSocketClosed(socket, reason));
      this.subscribe(socket);
      this.retryMs = RETRY_MIN_MS;
      this.log.info(`connected to t3code ${this.environment?.serverVersion ?? ''} at ${origin}`);
      this.setConnection({ kind: 'connected' });
    } catch (error) {
      if (error instanceof AuthError) {
        const expired = !!this.token.expiresAt && Date.parse(this.token.expiresAt) <= Date.now();
        this.token = undefined;
        await this.tokens.save(undefined);
        if (expired) {
          // Tokens last 30 days; an expiry isn't the user revoking us, so re-pair quietly.
          this.log.info('token expired; re-pairing');
          await this.pair().catch(() => undefined);
          return;
        }
        this.log.warn('token rejected; pairing required');
        this.setConnection({ kind: 'unpaired', message: 'Revoked — press to pair' });
        return;
      }
      this.scheduleRetry((error as Error).message);
    }
  }

  private subscribe(socket: RpcSocket): void {
    socket
      .stream<ShellStreamItem>('orchestration.subscribeShell', {}, (item) => this.onShellItem(item))
      .done.catch((error) => this.log.warn('shell stream ended', (error as Error).message));
    socket
      .stream<ServerConfigEvent>('subscribeServerConfig', {}, (event) => this.onConfigEvent(event))
      .done.catch((error) => this.log.warn('config stream ended', (error as Error).message));
    for (const [threadId, watch] of this.contexts) this.openContextStream(threadId, watch);
  }

  private onShellItem(item: ShellStreamItem): void {
    switch (item.kind) {
      case 'snapshot': {
        for (const p of item.snapshot.projects) this.projects.set(p.id, p);
        // A snapshot carrying resolvedRepositoryIdentityRoots only enriches projects.
        if (item.resolvedRepositoryIdentityRoots !== undefined) break;
        this.projects.clear();
        for (const p of item.snapshot.projects) this.projects.set(p.id, p);
        this.threads.clear();
        for (const t of item.snapshot.threads) this.threads.set(t.id, t);
        this.synced = true;
        break;
      }
      case 'thread.updated':
        if (item.location === 'active') this.threads.set(item.thread.id, item.thread);
        else this.threads.delete(item.thread.id);
        break;
      case 'thread.removed':
        this.threads.delete(item.threadId);
        break;
      case 'project.updated':
        this.projects.set(item.project.id, item.project);
        break;
      case 'project.removed':
        this.projects.delete(item.projectId);
        break;
      case 'snapshot-required':
        // Only sent for resumes we never request; start over to be safe.
        this.socket?.close('snapshot required');
        return;
      default:
        return;
    }
    this.changed();
  }

  private onConfigEvent(event: ServerConfigEvent): void {
    let providers: ServerProvider[] | undefined;
    if (event.type === 'snapshot') providers = (event as { config: { providers: ServerProvider[] } }).config.providers;
    else if (event.type === 'providerStatuses') {
      providers = (event as { payload: { providers: ServerProvider[] } }).payload.providers;
    }
    if (providers) {
      this.providers = providers;
      this.changed();
    }
  }

  private onSocketClosed(socket: RpcSocket, reason: string): void {
    if (this.socket !== socket) return;
    this.socket = undefined;
    this.synced = false;
    for (const watch of this.contexts.values()) watch.stream = undefined;
    if (this.token) this.scheduleRetry(reason);
  }

  private scheduleRetry(message: string): void {
    this.setConnection({ kind: 'offline', message });
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), this.retryMs);
    this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2);
  }

  private disconnect(): void {
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close('disconnect');
    this.synced = false;
  }

  private setConnection(connection: Connection): void {
    const changed = JSON.stringify(connection) !== JSON.stringify(this.connection);
    this.connection = connection;
    if (changed) {
      if (connection.kind === 'offline') this.log.info('t3code offline:', connection.message);
      this.changed();
    }
  }

  /** Coalesces bursts of stream updates into one `change` per tick window. */
  private changed(): void {
    if (this.changeQueued) return;
    this.changeQueued = true;
    setTimeout(() => {
      this.changeQueued = false;
      this.emit('change');
    }, 50);
  }
}

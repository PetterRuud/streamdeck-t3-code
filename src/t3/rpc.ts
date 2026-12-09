/**
 * Minimal client for t3code's Effect RPC protocol over WebSocket (`/ws`).
 *
 * Each frame is one JSON message (or an array of them):
 *   → {_tag:"Request", id, tag, payload, headers:[]}
 *   ← {_tag:"Chunk", requestId, values:[…]}    stream item(s); must be Acked
 *   → {_tag:"Ack", requestId}
 *   ← {_tag:"Exit", requestId, exit:{_tag:"Success", value} | {_tag:"Failure", cause}}
 *   → {_tag:"Interrupt", requestId}            cancels a stream
 *   ↔ {_tag:"Ping"} / {_tag:"Pong"}
 */

type Exit = { _tag: 'Success'; value: unknown } | { _tag: 'Failure'; cause: unknown };

type ServerMessage =
  | { _tag: 'Chunk'; requestId: string; values: unknown[] }
  | { _tag: 'Exit'; requestId: string; exit: Exit }
  | { _tag: 'Defect'; defect: unknown }
  | { _tag: 'Pong' }
  | { _tag: string; requestId?: string };

type Pending = {
  onValue?: (value: unknown) => void;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export class RpcError extends Error {
  constructor(
    message: string,
    readonly tag?: string,
    readonly cause?: unknown
  ) {
    super(message);
  }
}

/** Pulls a readable message out of an Effect `Cause` (an array of reasons). */
export function describeCause(cause: unknown): { message: string; tag?: string } {
  const reasons = Array.isArray(cause) ? cause : [cause];
  for (const reason of reasons) {
    if (!reason || typeof reason !== 'object') continue;
    const r = reason as { _tag?: string; error?: unknown; defect?: unknown };
    const inner = (r.error ?? r.defect) as { _tag?: string; message?: string } | string | undefined;
    if (typeof inner === 'string') return { message: inner, tag: r._tag };
    if (inner && typeof inner === 'object') {
      return { message: inner.message ?? inner._tag ?? r._tag ?? 'RPC failed', tag: inner._tag };
    }
    if (r._tag === 'Interrupt') return { message: 'Interrupted', tag: 'Interrupt' };
  }
  return { message: 'RPC failed' };
}

export type StreamHandle = {
  /** Resolves when the stream ends normally, rejects on failure or disconnect. */
  done: Promise<void>;
  cancel(): void;
};

const PING_MS = 10_000;
const DEAD_MS = 30_000;

export class RpcSocket {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<string, Pending>();
  private pingTimer?: ReturnType<typeof setInterval>;
  private lastSeen = Date.now();
  private closed = false;
  private closeListeners: ((reason: string) => void)[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (ev) => this.onFrame(typeof ev.data === 'string' ? ev.data : String(ev.data));
    ws.onclose = (ev) => this.shutdown(`socket closed (${ev.code}${ev.reason ? ` ${ev.reason}` : ''})`);
    ws.onerror = () => this.shutdown('socket error');
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastSeen > DEAD_MS) {
        this.close('no response from t3code');
        return;
      }
      this.send({ _tag: 'Ping' });
    }, PING_MS);
  }

  /** Opens the socket; rejects if it fails to open within `timeoutMs`. */
  static connect(url: string, timeoutMs = 8000): Promise<RpcSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.close();
        reject(new RpcError('timed out connecting to t3code'));
      }, timeoutMs);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve(new RpcSocket(ws));
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new RpcError('could not connect to t3code'));
      };
    });
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  onClose(listener: (reason: string) => void): void {
    this.closeListeners.push(listener);
  }

  /** Unary call; resolves with the success value. */
  request<T = unknown>(tag: string, payload: unknown, timeoutMs = 15_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.start(tag, payload, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      if (id === undefined) return;
      setTimeout(() => {
        if (this.pending.delete(id)) {
          this.send({ _tag: 'Interrupt', requestId: id });
          reject(new RpcError(`${tag} timed out`));
        }
      }, timeoutMs);
    });
  }

  /** Streaming call; `onValue` gets each stream item in order. */
  stream<T = unknown>(tag: string, payload: unknown, onValue: (value: T) => void): StreamHandle {
    let id: string | undefined;
    const done = new Promise<void>((resolve, reject) => {
      id = this.start(tag, payload, {
        onValue: onValue as (v: unknown) => void,
        resolve: () => resolve(),
        reject,
      });
    });
    return {
      done,
      cancel: () => {
        if (id !== undefined && this.pending.delete(id)) this.send({ _tag: 'Interrupt', requestId: id });
      },
    };
  }

  close(reason = 'closed'): void {
    try {
      this.ws.close();
    } catch {
      // already closing
    }
    this.shutdown(reason);
  }

  private start(tag: string, payload: unknown, pending: Pending): string | undefined {
    if (this.closed) {
      pending.reject(new RpcError('not connected to t3code'));
      return undefined;
    }
    const id = String(this.nextId++);
    this.pending.set(id, pending);
    this.send({ _tag: 'Request', id, tag, payload, headers: [] });
    return id;
  }

  private send(message: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private onFrame(data: string): void {
    this.lastSeen = Date.now();
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    for (const message of (Array.isArray(parsed) ? parsed : [parsed]) as ServerMessage[]) {
      this.onMessage(message);
    }
  }

  private onMessage(message: ServerMessage): void {
    if (message._tag === 'Chunk' && 'values' in message) {
      // The server holds the stream until each chunk is acknowledged.
      this.send({ _tag: 'Ack', requestId: message.requestId });
      const pending = this.pending.get(message.requestId);
      for (const value of message.values) pending?.onValue?.(value);
    } else if (message._tag === 'Exit' && 'exit' in message) {
      const pending = this.pending.get(message.requestId);
      this.pending.delete(message.requestId);
      if (!pending) return;
      if (message.exit._tag === 'Success') pending.resolve(message.exit.value);
      else {
        const { message: text, tag } = describeCause(message.exit.cause);
        pending.reject(new RpcError(text, tag, message.exit.cause));
      }
    } else if (message._tag === 'Defect') {
      this.close(`t3code protocol error: ${describeCause([message]).message}`);
    }
  }

  private shutdown(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pingTimer);
    const error = new RpcError(reason);
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    for (const listener of this.closeListeners) listener(reason);
  }
}

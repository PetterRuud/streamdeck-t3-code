import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Finding and pairing with the t3code server running on this machine.
 *
 * The desktop app writes `<T3CODE_HOME>/userdata/server-runtime.json` with the
 * server's origin. Third-party clients authenticate with a bearer token that
 * they get by exchanging a one-time pairing code at `POST /oauth/token`. The
 * plugin can mint that code itself through the app's bundled `t3` CLI
 * (`t3 auth pairing create`), or the user can paste one from
 * Settings → Authorized clients.
 */

/** The only scopes the plugin needs: read thread state, stop/approve/send. */
export const SCOPES = ['orchestration:read', 'orchestration:operate'] as const;
export const CLIENT_LABEL = 'Stream Deck';

export function t3Home(): string {
  return process.env.T3CODE_HOME || path.join(os.homedir(), '.t3');
}

export type Runtime = { origin: string; serverVersion?: string; pid?: number };

/** The running server's origin, or the default when the runtime file is missing. */
export async function readRuntime(): Promise<Runtime> {
  try {
    const raw = await fs.readFile(path.join(t3Home(), 'userdata', 'server-runtime.json'), 'utf8');
    const json = JSON.parse(raw) as { origin?: string; host?: string; port?: number; serverVersion?: string; pid?: number };
    const origin = json.origin ?? (json.port ? `http://${json.host ?? '127.0.0.1'}:${json.port}` : undefined);
    if (origin) return { origin: origin.replace(/\/$/, ''), serverVersion: json.serverVersion, pid: json.pid };
  } catch {
    // fall through to the default port
  }
  return { origin: 'http://127.0.0.1:3773' };
}

type CliCommand = { file: string; args: string[]; env: NodeJS.ProcessEnv };

/**
 * How to run the desktop app's bundled `t3` CLI. On Windows `~/.t3/bin/t3.cmd`
 * wraps `"<app>.exe" "<server.asar>/…/bin.mjs" %*` with ELECTRON_RUN_AS_NODE=1;
 * we run the exe directly to avoid cmd.exe quoting.
 */
export async function findCli(): Promise<CliCommand | undefined> {
  const bin = path.join(t3Home(), 'bin');
  const env = { ...process.env, T3CODE_HOME: t3Home() };
  if (process.platform === 'win32') {
    try {
      const text = await fs.readFile(path.join(bin, 't3.cmd'), 'utf8');
      const match = text.match(/^"([^"]+\.exe)" "([^"]+)" %\*/m);
      if (match) {
        return {
          file: match[1],
          args: [match[2]],
          env: { ...env, ELECTRON_RUN_AS_NODE: '1', T3CODE_DESKTOP_CLI_LAUNCHER: '1' },
        };
      }
    } catch {
      return undefined;
    }
    return undefined;
  }
  const script = path.join(bin, 't3');
  try {
    await fs.access(script);
    return { file: script, args: [], env };
  } catch {
    return undefined;
  }
}

/** The installed app executable (Windows), read from the CLI wrapper. */
export async function findAppExecutable(): Promise<string | undefined> {
  const cli = await findCli();
  return cli && /\.exe$/i.test(cli.file) ? cli.file : undefined;
}

function run(cmd: CliCommand, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd.file, [...cmd.args, ...args], { env: cmd.env, timeout: 30_000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim() || error.message));
      else resolve(stdout);
    });
  });
}

/** Mints a short-lived, single-use pairing code through the `t3` CLI. */
export async function createPairingCode(): Promise<string> {
  const cli = await findCli();
  if (!cli) throw new Error('t3 CLI not found — paste a pairing code instead');
  const scopeArgs = SCOPES.flatMap((s) => ['--scope', s]);
  const out = await run(cli, ['auth', 'pairing', 'create', ...scopeArgs, '--ttl', '5m', '--label', CLIENT_LABEL, '--json']);
  const json = JSON.parse(out.slice(out.indexOf('{'))) as { credential?: string };
  if (!json.credential) throw new Error('t3 CLI did not return a pairing code');
  return json.credential;
}

/** Accepts a bare code or a `…/pair#token=CODE` link. */
export function normalizePairingCode(input: string): string {
  const fromLink = input.match(/[#?&]token=([^&\s]+)/);
  return (fromLink ? decodeURIComponent(fromLink[1]) : input).replace(/[\s-]/g, '').toUpperCase();
}

export type Token = { accessToken: string; expiresAt?: string };

/** Exchanges a pairing code for a bearer token (`POST /oauth/token`). */
export async function exchangePairingCode(origin: string, code: string): Promise<Token> {
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
    subject_token: normalizePairingCode(code),
    subject_token_type: 'urn:t3:params:oauth:token-type:environment-bootstrap',
    requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
    scope: SCOPES.join(' '),
    client_label: CLIENT_LABEL,
    client_device_type: 'desktop',
    client_os: process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux',
  });
  const res = await fetch(`${origin}/oauth/token`, { method: 'POST', body, signal: AbortSignal.timeout(10_000) });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `pairing failed (HTTP ${res.status})`);
  }
  return {
    accessToken: json.access_token,
    expiresAt: json.expires_in ? new Date(Date.now() + json.expires_in * 1000).toISOString() : undefined,
  };
}

export class AuthError extends Error {}

/** Short-lived ticket for the WebSocket upgrade (`POST /api/auth/websocket-ticket/rpc`). */
export async function websocketTicket(origin: string, accessToken: string): Promise<string> {
  const res = await fetch(`${origin}/api/auth/websocket-ticket/rpc`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403) throw new AuthError('t3code rejected the saved token');
  if (!res.ok) throw new Error(`t3code ticket request failed (HTTP ${res.status})`);
  const json = (await res.json()) as { ticket: string };
  return json.ticket;
}

export function socketUrl(origin: string, ticket: string): string {
  return `${origin.replace(/^http/, 'ws')}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`;
}

/** Deep link that opens a thread in the desktop app. */
export function threadLink(environmentId: string, threadId: string): string {
  return `t3code://threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
}

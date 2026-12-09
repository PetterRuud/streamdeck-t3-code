import streamDeck from '@elgato/streamdeck';

import { Approve } from './actions/approve';
import { ContextWindow } from './actions/context-window';
import { PushToTalk } from './actions/push-to-talk';
import { Stop } from './actions/stop';
import { ThreadStatus } from './actions/thread-status';
import { UsageLimits } from './actions/usage';
import { T3Client, type TokenStore } from './t3/client';
import type { Token } from './t3/local';

// "trace" logs every message between Stream Deck and the plugin; keep it at "info" normally.
streamDeck.logger.setLevel('info');
const logger = streamDeck.logger.createScope('t3code');

type GlobalSettings = {
  accessToken?: string;
  expiresAt?: string;
  /** Set after the first successful pairing, so a revoked token isn't silently re-minted. */
  pairedBefore?: boolean;
};

/** The bearer token lives in Stream Deck's global settings (shared by all keys). */
const tokens: TokenStore = {
  async load() {
    const settings = await streamDeck.settings.getGlobalSettings<GlobalSettings>();
    const token: Token | undefined = settings.accessToken
      ? { accessToken: settings.accessToken, expiresAt: settings.expiresAt }
      : undefined;
    return { token, pairedBefore: settings.pairedBefore };
  },
  async save(token) {
    const current = await streamDeck.settings.getGlobalSettings<GlobalSettings>();
    await streamDeck.settings.setGlobalSettings<GlobalSettings>({
      pairedBefore: current.pairedBefore || !!token,
      ...(token ? { accessToken: token.accessToken, expiresAt: token.expiresAt } : {}),
    });
  },
};

const t3 = new T3Client(tokens, logger);

streamDeck.actions.registerAction(new ThreadStatus(t3));
streamDeck.actions.registerAction(new Approve(t3));
streamDeck.actions.registerAction(new Stop(t3));
streamDeck.actions.registerAction(new UsageLimits(t3));
streamDeck.actions.registerAction(new ContextWindow(t3));
streamDeck.actions.registerAction(new PushToTalk(t3));

await streamDeck.connect();
await t3.start();

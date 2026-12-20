/**
 * The single Blocks SDK instance for this app. Every Blocks call goes through
 * `blocksClient` — no raw fetch against Blocks APIs anywhere in the codebase.
 */
import { createBlocksClient } from '@seliseblocks/client';
import { blocksConfig } from './config';

export const blocksClient = createBlocksClient({
  apiUrl: blocksConfig.apiUrl,
  xBlocksKey: blocksConfig.xBlocksKey,
  oidc: {
    clientId: blocksConfig.oidcClientId,
    url: blocksConfig.oidcUrl,
    scope: blocksConfig.oidcScope,
    // redirectUri intentionally omitted: the SDK derives `${origin}/login/callback`,
    // which is exactly what the registered OIDC client expects.
  },
});

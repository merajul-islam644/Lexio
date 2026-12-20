/**
 * Blocks runtime configuration, read once from Vite env vars.
 *
 * VITE_BLOCKS_API_URL must share the app's registrable domain (for
 * dbqvyc.slsblx.com that is https://blocksapi.slsblx.com) — the hosted-login
 * session cookie is only stored and sent on same-site API calls.
 */

export const blocksConfig = {
  apiUrl: import.meta.env.VITE_BLOCKS_API_URL ?? '',
  xBlocksKey: import.meta.env.VITE_BLOCKS_X_BLOCKS_KEY ?? '',
  oidcClientId: import.meta.env.VITE_BLOCKS_OIDC_CLIENT_ID ?? '',
  oidcUrl: import.meta.env.VITE_BLOCKS_OIDC_URL ?? '',
  oidcScope: import.meta.env.VITE_BLOCKS_OIDC_SCOPE || 'openid profile',
} as const;

/** True when hosted login can actually run: client id, IAM authority, API base and tenant key all present. */
export function isLoginConfigured(): boolean {
  return Boolean(blocksConfig.apiUrl && blocksConfig.oidcUrl && blocksConfig.oidcClientId && blocksConfig.xBlocksKey);
}

/** The exact callback URL this app expects IAM to redirect back to. */
export function loginCallbackUrl(): string {
  return `${window.location.origin}/login/callback`;
}

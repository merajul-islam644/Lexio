/**
 * Hosted-login session logic: start (redirect to IAM), complete (callback
 * exchange), session check (IAM is the source of truth — the default flow
 * holds no locally readable token) and sign-out.
 */
import { blocksClient } from './client';
import { isLoginConfigured } from './config';

/** Redirect the browser to the Blocks-hosted login. Resolves only on failure (navigation happens on success). */
export async function startLogin(): Promise<void> {
  if (!isLoginConfigured()) {
    throw new Error(
      'Login is not configured. Set VITE_BLOCKS_API_URL, VITE_BLOCKS_OIDC_URL, VITE_BLOCKS_OIDC_CLIENT_ID and VITE_BLOCKS_X_BLOCKS_KEY in .env.',
    );
  }
  await blocksClient.auth.idp.redirectToProvider();
}

export interface LoginResult {
  ok: boolean;
  message?: string;
}

/** Complete the hosted-login flow from the `/login/callback` URL. Never throws — returns a result. */
export async function completeLogin(callbackUrl: string): Promise<LoginResult> {
  try {
    const response = await blocksClient.auth.idp.callback(callbackUrl);
    const data = response as { error?: string; error_description?: string } | null | undefined;
    if (data && data.error) {
      return { ok: false, message: data.error_description || data.error };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Sign-in could not be completed.' };
  }
}

/** Ask IAM whether the browser holds a valid session cookie. */
export async function isBlocksAuthenticated(): Promise<boolean> {
  try {
    return await blocksClient.auth.isAuthenticated();
  } catch {
    return false;
  }
}

/** End the IAM session. Best-effort: local cleanup proceeds even if IAM already dropped it. */
export async function signOutBlocks(): Promise<void> {
  try {
    await blocksClient.auth.logout();
  } catch {
    // Session may already be gone; local state cleanup still proceeds.
  }
}

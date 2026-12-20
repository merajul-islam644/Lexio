/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Blocks API base for this app's registrable domain, e.g. https://blocksapi.slsblx.com */
  readonly VITE_BLOCKS_API_URL?: string;
  /** IAM authority, e.g. https://iam.seliseblocks.com */
  readonly VITE_BLOCKS_OIDC_URL?: string;
  /** Public browser OIDC client id registered for this app */
  readonly VITE_BLOCKS_OIDC_CLIENT_ID?: string;
  /** Public project (tenant) key sent as x-blocks-key */
  readonly VITE_BLOCKS_X_BLOCKS_KEY?: string;
  /** OIDC scope; defaults to "openid profile" */
  readonly VITE_BLOCKS_OIDC_SCOPE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

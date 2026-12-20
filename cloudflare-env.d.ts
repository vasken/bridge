// Augments the OpenNext `CloudflareEnv` with this app's own bindings, so
// `getCloudflareContext().env.SHARE_LINKS` is typed in route handlers.
declare global {
  interface CloudflareEnv {
    /** KV namespace backing the /s/<id> short links. */
    SHARE_LINKS?: KVNamespace;
  }
}

export {};

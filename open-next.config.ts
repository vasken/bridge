import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No ISR/`revalidate` in this app, so no incremental cache override is needed.
// See https://opennext.js.org/cloudflare/caching if you add ISR later.
export default defineCloudflareConfig();

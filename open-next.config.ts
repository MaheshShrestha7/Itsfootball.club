import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";

// Makes `fetch(..., { next: { revalidate } })` actually cache in production (the default cache keeps
// nothing). Saved in the R2 bucket bound as NEXT_INC_CACHE_R2_BUCKET (wrangler.json), with a copy in
// each data centre's cache for speed. Pages stay dynamic (app/layout.tsx), so only those public,
// signed-out reads are cached, each for its own revalidate time.
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: "long-lived" }),
});

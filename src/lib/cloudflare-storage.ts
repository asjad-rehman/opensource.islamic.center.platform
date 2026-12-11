import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { DurableObjectNamespace, R2Bucket } from "@cloudflare/workers-types";
import type { RateWindow } from "../../cloudflare/rate-window";

export function cloudflareStorage() {
  try {
    return getCloudflareContext().env as CloudflareEnv & {
      SITE_CONTENT: R2Bucket;
      RATE_WINDOWS: DurableObjectNamespace<RateWindow>;
    };
  } catch {
    return undefined; // Static generation and standalone local development.
  }
}

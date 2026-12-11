import { DurableObject } from "cloudflare:workers";

export class RateWindow extends DurableObject {
  async take(limit: number, seconds: number) {
    const now = Date.now();
    const kv = this.ctx.storage.kv;
    let window = kv.get<{ until: number; count: number }>("window");
    if (!window || window.until <= now) {
      window = { until: now + seconds * 1000, count: 0 };
      // Schedule cleanup before returning from this event.
      void this.ctx.storage.setAlarm(window.until);
    }
    window.count++;
    kv.put("window", window);
    const ok = window.count <= limit;
    return { ok, retryAfter: ok ? 0 : Math.ceil((window.until - now) / 1000) };
  }

  reset() { this.ctx.storage.kv.delete("window"); }

  async alarm() {
    const window = this.ctx.storage.kv.get<{ until: number }>("window");
    if (window && window.until <= Date.now()) this.reset();
  }
}

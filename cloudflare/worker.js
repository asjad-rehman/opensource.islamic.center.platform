import handler from "../.open-next/worker.js";

export { RamadanReservations } from "./ramadan-reservations";
export { RateWindow } from "./rate-window";

export default {
  ...handler,
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = request.headers;
    if (request.method !== "GET" || url.pathname !== "/" || url.search ||
        !headers.get("accept")?.includes("text/html") ||
        ["cookie", "authorization", "rsc", "next-router-state-tree", "next-router-prefetch",
          "next-router-segment-prefetch", "next-url", "range", "if-none-match", "if-modified-since"]
          .some(name => headers.has(name))) {
      return handler.fetch(request, env, ctx);
    }

    // This route renders the same public document for every anonymous visitor.
    // Normalize the render request so client-specific headers cannot shape a cached page.
    const key = new Request(url.origin + "/?ich-home-version=" + env.VERSION.id);
    const cached = await caches.default.match(key);
    const response = cached ?? await handler.fetch(new Request(url, {
      headers: { accept: "text/html" },
    }), env, ctx);
    if (!cached && response.status === 200 && response.headers.get("content-type")?.includes("text/html") &&
        !response.headers.has("set-cookie")) {
      const entry = new Response(response.clone().body, response);
      // Expire by the next minute, including the change of local prayer date at midnight.
      entry.headers.set("cache-control", "public, max-age=" + Math.max(1, 60 - new Date().getUTCSeconds()));
      ctx.waitUntil(caches.default.put(key, entry));
    }
    const navigation = new Response(response.body, response);
    navigation.headers.set("cache-control", "private, no-store");
    navigation.headers.set("x-ich-edge-cache", cached ? "HIT" : "MISS");
    return navigation;
  },
};

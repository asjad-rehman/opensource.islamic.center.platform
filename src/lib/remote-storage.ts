import announcements from "../../public/announcements.json";
import board from "../../public/board.json";
import events from "../../public/events.json";
import halal_resources from "../../public/halal_resources.json";
import impact from "../../public/impact.json";
import jamaat from "../../public/jamaat.json";
import programs from "../../public/programs.json";
import resource_links from "../../public/resource_links.json";
import settings from "../../public/settings.json";
import { cloudflareStorage } from "./cloudflare-storage";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { Redis } from "@upstash/redis";
import { revalidateTag } from "next/cache";

const seeds: Record<string, unknown> = { announcements, board, events, halal_resources, impact, jamaat, programs, resource_links, settings };

// Initialize Redis if credentials are in env (supports Upstash and Vercel KV env vars)
const redisUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const hasRedis = !!(redisUrl && redisToken);

let _redis: Redis | null = null;
function getRedis(): Redis | null {
  if (!hasRedis) return null;
  if (!_redis) {
    _redis = new Redis({ url: redisUrl!, token: redisToken! });
  }
  return _redis;
}

// The repository that stores site content. Override these when running a fork.
const GH_OWNER = process.env.CONTENT_REPO_OWNER || "asjad-rehman";
const GH_REPO = process.env.CONTENT_REPO_NAME || "opensource.islamic.center.platform";
const GH_BRANCH = process.env.CONTENT_REPO_BRANCH || "main";

// Support common naming conventions for the GitHub token
const getGitHubToken = () => process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_PAT;

// Log detected configurations to help trace deployment settings in Vercel console
if (typeof window === "undefined") {
  const token = getGitHubToken();
  if (!hasRedis && !token) {
    console.warn("[remote-storage] WARNING: Neither Redis/KV nor GitHub Token environment variables are configured. Changes will NOT persist across serverless instances.");
  } else {
    console.log(`[remote-storage] Active storage engines: ${hasRedis ? "[Redis/KV] " : ""}${token ? "[GitHub Contents API]" : ""}`);
  }
}

/**
 * Reads data from:
 * 1. Redis (if available)
 * 2. GitHub API Contents (if token available - bypasses raw CDN cache)
 * 3. Local /tmp/<key>.json
 * 4. public/<key>.json
 * 5. Fallback seed
 */
export async function remoteRead<T>(name: string, fallback: T): Promise<T> {
  const env = cloudflareStorage();
  if (env) {
    const object = await env.SITE_CONTENT.get(`content/${name}.json`);
    if (object) return object.json<T>();
    return (seeds[name] as T | undefined) ?? fallback;
  }
  const tmpPath = `/tmp/ichattiesburg-${name}.json`;
  const bundlePath = join(process.cwd(), "public", `${name}.json`);

  // Fast path: the shared Redis/KV cache.
  const redis = getRedis();
  if (redis) {
    try {
      const cached = await redis.get<T>(`ichattiesburg:${name}`);
      if (cached) return cached;
    } catch (e) {
      console.warn(`[remote-storage] Redis read failed for ${name}:`, e);
    }
  }

  // The Contents API (not raw.githubusercontent.com) so we don't get a stale,
  // CDN-cached file right after an admin edit. Backfill Redis on the way out.
  const token = getGitHubToken();
  if (token) {
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/${name}.json?ref=${encodeURIComponent(GH_BRANCH)}`;
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "ichattiesburg-site",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json() as { content: string };
        const decoded = Buffer.from(json.content, "base64").toString("utf-8");
        const parsed = JSON.parse(decoded) as T;

        if (redis) {
          await redis.set(`ichattiesburg:${name}`, parsed).catch(() => {});
        }
        return parsed;
      }
      console.warn(`[remote-storage] GitHub API read returned ${res.status} for ${name}`);
    } catch (e) {
      console.warn(`[remote-storage] GitHub API read failed for ${name}:`, e);
    }
  }

  // Scratch file left by an earlier save on this same instance.
  try {
    if (existsSync(tmpPath)) {
      const data = JSON.parse(readFileSync(tmpPath, "utf-8"));
      return data as T;
    }
  } catch { /* ignore */ }

  // Seed content bundled with the build.
  try {
    if (existsSync(bundlePath)) {
      const data = JSON.parse(readFileSync(bundlePath, "utf-8"));
      return data as T;
    }
  } catch { /* ignore */ }

  return fallback;
}

/**
 * Writes data to every configured backend:
 * 1. Redis / KV (if available) — durable, shared across serverless instances
 * 2. GitHub API (if token available) — durable, shared
 * 3. Local /tmp/<key>.json — development fallback
 *
 * A "durable" backend is Redis/KV or GitHub. The write throws only when at
 * least one durable backend was configured and *every* configured durable
 * backend failed. Production requires at least one durable backend.
 */
export async function remoteWrite<T>(name: string, data: T): Promise<void> {
  const env = cloudflareStorage();
  if (env) {
    await env.SITE_CONTENT.put(`content/${name}.json`, JSON.stringify(data));
    revalidateTag(`ich:${name}`, { expire: 0 });
    return;
  }
  const tmpPath = `/tmp/ichattiesburg-${name}.json`;

  const redis = getRedis();
  const token = getGitHubToken();
  if (process.env.NODE_ENV === "production" && !redis && !token) {
    throw new Error("Durable content storage is not configured.");
  }
  let durableConfigured = false;
  let durableOk = false;
  let lastDurableError: unknown = null;

  // 1. Write to Redis / KV
  if (redis) {
    durableConfigured = true;
    try {
      await redis.set(`ichattiesburg:${name}`, data);
      durableOk = true;
    } catch (e) {
      lastDurableError = e;
      console.warn(`[remote-storage] Redis write failed for ${name}:`, e);
    }
  }

  // 2. Commit to GitHub
  if (token) {
    durableConfigured = true;
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/${name}.json`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "ichattiesburg-site",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    try {
      const shaRes = await fetch(`${url}?ref=${encodeURIComponent(GH_BRANCH)}`, { headers, cache: "no-store" });
      let sha: string | undefined;
      if (shaRes.ok) {
        const body = await shaRes.json() as { sha: string };
        sha = body.sha;
      }

      const contentB64 = Buffer.from(JSON.stringify(data, null, 2)).toString("base64");
      const putRes = await fetch(url, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          message: `chore: update ${name} via admin dashboard`,
          content: contentB64,
          sha,
          branch: GH_BRANCH,
        }),
      });

      if (!putRes.ok) {
        const errBody = await putRes.json().catch(() => ({}));
        throw new Error(`GitHub PUT failed for ${name} (${putRes.status}): ${JSON.stringify(errBody)}`);
      }
      durableOk = true;
    } catch (e: unknown) {
      lastDurableError = e;
      console.error(`[remote-storage] GitHub write error for ${name}:`, e);
    }
  }

  // Only surface an error if a durable backend was configured and all failed.
  if (durableConfigured && !durableOk) {
    throw lastDurableError instanceof Error
      ? lastDurableError
      : new Error(`Failed to persist ${name}`);
  }
  if (!durableConfigured) {
    writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  }
  // Expire only this document's cached dependants after persistence completes.
  // A failed save never evicts the last confirmed public content.
  revalidateTag(`ich:${name}`, { expire: 0 });
}

/**
 * Writes binary/base64 file to:
 * 1. Local /tmp/<name>
 * 2. GitHub API (public/uploads/<name>)
 */
export async function remoteWriteFile(name: string, contentB64: string): Promise<void> {
  const env = cloudflareStorage();
  if (env) {
    await env.SITE_CONTENT.put(`uploads/${name}`, Buffer.from(contentB64, "base64"));
    return;
  }
  const tmpPath = `/tmp/ichattiesburg-${name.replace(/\//g, "-")}`;

  // Try /tmp write
  try {
    writeFileSync(tmpPath, Buffer.from(contentB64, "base64"));
  } catch (e) {
    console.warn(`[remote-storage] /tmp write failed for ${name}:`, e);
  }

  // Try local public folder write (for dev environments)
  try {
    const publicPath = join(process.cwd(), "public", "uploads", name);
    // ensure dir exists
    const dir = join(process.cwd(), "public", "uploads");
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(publicPath, Buffer.from(contentB64, "base64"));
  } catch { /* read-only filesystem in production; GitHub + /tmp cover it */ }

  const token = getGitHubToken();
  if (token) {
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/uploads/${name}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "ichattiesburg-site",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    try {
      const shaRes = await fetch(url, { headers, cache: "no-store" });
      let sha: string | undefined;
      if (shaRes.ok) {
        const body = await shaRes.json() as { sha: string };
        sha = body.sha;
      }
      
      const putRes = await fetch(url, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          message: `chore: upload ${name} via admin dashboard`,
          content: contentB64,
          sha,
          branch: GH_BRANCH,
        }),
      });
      
      if (!putRes.ok) {
        const errBody = await putRes.json().catch(() => ({}));
        throw new Error(`GitHub PUT failed for ${name} (${putRes.status}): ${JSON.stringify(errBody)}`);
      }
    } catch (e: unknown) {
      console.error(`[remote-storage] GitHub write error for file ${name}:`, e);
      throw e;
    }
  }
}


/**
 * Reads an uploaded file that isn't in the deployed build yet (it was uploaded
 * after the last deploy). Checks this instance's /tmp copy, then GitHub.
 */
export async function remoteReadFile(name: string): Promise<Buffer | null> {
  const env = cloudflareStorage();
  if (env) {
    const object = await env.SITE_CONTENT.get(`uploads/${name}`);
    return object ? Buffer.from(await object.arrayBuffer()) : null;
  }
  const tmpPath = `/tmp/ichattiesburg-${name.replace(/\//g, "-")}`;
  try {
    if (existsSync(tmpPath)) return readFileSync(tmpPath);
  } catch { /* ignore */ }

  const token = getGitHubToken();
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/uploads/${encodeURIComponent(name)}?ref=${GH_BRANCH}`;
  try {
    const res = await fetch(url, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        Accept: "application/vnd.github.raw+json",
        "User-Agent": "ichattiesburg-site",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

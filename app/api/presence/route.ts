/**
 * Presence counter (REQ-31, REQ-33). Each open tab posts a heartbeat with a
 * random id. The id goes into a Redis sorted set scored by time, entries older
 * than the activity window are dropped, and the live count is returned. No
 * cookies, no personal data. The Redis service is Upstash (Vercel Marketplace),
 * reached over its REST API. If it is not configured the route answers 503 and
 * the readout shows a dash, never a made-up number.
 *
 * Env: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or the KV_REST_API_URL
 * and KV_REST_API_TOKEN names the Marketplace integration may inject).
 */
import { liveDataConfig } from "@/config/opening.config";

const KEY = "erebos:presence";
const ID = /^[A-Za-z0-9-]{8,64}$/;

const hits = new Map<string, { n: number; start: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > 60_000) {
    hits.set(ip, { n: 1, start: now });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  h.n += 1;
  return h.n > liveDataConfig.rateLimitPerMinute;
}

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export async function POST(request: Request): Promise<Response> {
  const redis = redisConfig();
  if (!redis) return Response.json({ error: "presence unavailable" }, { status: 503 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) return Response.json({ error: "rate limited" }, { status: 429 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const { tabId, leave } = (body ?? {}) as { tabId?: unknown; leave?: unknown };
  if (typeof tabId !== "string" || !ID.test(tabId)) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }

  const now = Date.now();
  const cutoff = now - liveDataConfig.activityWindowMs;
  const commands: (string | number)[][] =
    leave === true
      ? [["ZREM", KEY, tabId]]
      : [["ZADD", KEY, now, tabId]];
  commands.push(["ZREMRANGEBYSCORE", KEY, "-inf", cutoff]);
  commands.push(["ZCOUNT", KEY, cutoff, "+inf"]);
  commands.push(["EXPIRE", KEY, 120]);

  try {
    const res = await fetch(`${redis.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${redis.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(liveDataConfig.requestTimeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return Response.json({ error: "presence unavailable" }, { status: 503 });
    const out = (await res.json()) as { result?: unknown }[];
    const counted = out[commands.length - 2]?.result;
    const count = typeof counted === "number" ? counted : Number(counted);
    if (!Number.isFinite(count)) return Response.json({ error: "presence unavailable" }, { status: 503 });
    // The caller is always counted (REQ-31), so the count is at least 1.
    return Response.json({ count: leave === true ? count : Math.max(1, count) });
  } catch {
    return Response.json({ error: "presence unavailable" }, { status: 503 });
  }
}
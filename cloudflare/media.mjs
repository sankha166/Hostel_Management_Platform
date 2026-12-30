// Only the public listing endpoint is reachable. Never forward client headers.
const photoPath = /^\/api\/public\/images\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;
const types = new Set(["image/webp", "image/jpeg", "image/png"]);
const ttl = 86400;
const maxSize = 8 * 1024 * 1024;

function failure(status) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

function image(body, type, seconds) {
  return new Response(body, { headers: {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "public, max-age=" + seconds,
  }});
}

function report(stage) {
  // No file IDs, credentials, request URLs or response bodies in application logs.
  console.warn(JSON.stringify({ event: "media_failure", stage }));
}

async function serve(url, id, env, ctx) {
  const origin = new URL(env.PUBLIC_ORIGIN);
  if (origin.protocol !== "https:" || origin.host === url.host) return failure(503);
  const small = url.search === "?size=card";
  const key = "v1:" + origin.host + ":" + id + (small ? ":card" : ":full");
  const edgeKey = new Request(url.href);
  try {
    const cached = await caches.default.match(edgeKey);
    if (cached) return cached;
  } catch { report("edge_read"); }

  // A dedicated KV namespace is optional. Retain the original expiry across regions.
  if (env.PHOTOS) {
    try {
      const { value, metadata } = await env.PHOTOS.getWithMetadata(key, "stream");
      const seconds = Math.floor((metadata?.until - Date.now()) / 1000);
      if (value && types.has(metadata?.type) && seconds > 0) {
        const hit = image(value, metadata.type, Math.min(seconds, ttl));
        ctx.waitUntil(caches.default.put(edgeKey, hit.clone()).catch(() => report("edge_write")));
        return hit;
      }
    } catch { report("kv_read"); }
  }

  const source = await fetch(origin.origin + url.pathname + url.search, {
    redirect: "manual", signal: AbortSignal.timeout(10000),
  });
  const type = source.headers.get("content-type");
  const size = Number(source.headers.get("content-length"));
  const policy = source.headers.get("cache-control") || "";
  // Until the updated API ships, accept only explicitly approved public listing
  // IDs from the legacy API. An explicit negative marker always wins.
  const marker = source.headers.get("x-rn-public-photo");
  const legacy = marker === null && env.LEGACY_PUBLIC_IDS?.split(",").includes(id) &&
    source.headers.get("content-disposition") === "inline" &&
    source.headers.get("x-content-type-options") === "nosniff";
  if (source.status !== 200 || !types.has(type) ||
      (marker !== "1" && !legacy) ||
      source.headers.has("set-cookie") || !/\bpublic\b/i.test(policy) ||
      /private|no-store|no-cache/i.test(policy)) {
    return failure(source.status === 404 ? 404 : 502);
  }
  // A response might already have spent time at the site's CDN.
  const maxAge = policy.match(/(?:^|,)\s*max-age=(\d+)/i);
  const age = Number(source.headers.get("age") || 0);
  const remaining = Math.min(legacy && small ? 3600 : ttl, Number(maxAge?.[1] ?? 0)) - age;
  if (!Number.isSafeInteger(remaining) || remaining <= 0 || age < 0) {
    return image(source.body, type, 0);
  }
  const reply = image(source.body, type, remaining);
  ctx.waitUntil(caches.default.put(edgeKey, reply.clone()).catch(() => report("edge_write")));
  if (env.PHOTOS && remaining >= 60 && size > 0 && size <= maxSize) {
    // A cloned response stream may lose its fixed length in Workers.
    ctx.waitUntil(reply.clone().arrayBuffer().then(bytes => {
      if (bytes.byteLength !== size) return;
      return env.PHOTOS.put(key, bytes, {
        expirationTtl: remaining, metadata: { type, until: Date.now() + remaining * 1000 },
      });
    }).catch(() => report("kv_write")));
  }
  return reply;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const match = photoPath.exec(url.pathname);
    if (!match || !["", "?size=card"].includes(url.search)) return failure(404);
    if (request.method !== "GET") return failure(405);
    try {
      return await serve(url, match[1], env, ctx);
    } catch {
      report("origin");
      return failure(502);
    }
  },
};

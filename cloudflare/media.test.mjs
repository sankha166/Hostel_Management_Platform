import assert from "node:assert/strict";
import test from "node:test";
import worker from "./media.mjs";

const path = "/api/public/images/0d7066a4-0383-4f45-a851-ff8c93d813b4";
const base = "https://media.example.org";
const origin = "https://api.example.org";

function setup(t, overrides = {}) {
  const edge = new Map();
  const kv = new Map();
  const tasks = [];
  const ctx = { waitUntil(task) { tasks.push(task); } };
  const env = {
    PUBLIC_ORIGIN: origin,
    PHOTOS: {
      async getWithMetadata(key) { return kv.get(key) ?? {}; },
      async put(key, body, { metadata }) {
        kv.set(key, { value: await new Response(body).arrayBuffer(), metadata });
      },
    },
  };
  const previous = globalThis.caches;
  t.after(() => {
    if (previous) globalThis.caches = previous;
    else delete globalThis.caches;
  });
  globalThis.caches = { default: {
    async match(req) { return edge.get(req.url)?.clone(); },
    async put(req, res) { edge.set(req.url, res); },
  }};
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(new URL(url).origin, origin);
    assert.equal(init.redirect, "manual");
    assert.equal(init.headers, undefined);
    const headers = new Headers({ "Content-Type": "image/webp", "X-RN-Public-Photo": "1",
      "Content-Length": "4", "Cache-Control": "public, max-age=86400", ...overrides });
    if (overrides["X-RN-Public-Photo"] === null) headers.delete("X-RN-Public-Photo");
    return new Response(url.endsWith("?size=card") ? "card" : "full", { headers });
  });
  async function request(route, method = "GET") {
    const req = new Request(base + route, { method, headers: { Cookie: "test", Authorization: "test" } });
    const response = await worker.fetch(req, env, ctx);
    await Promise.all(tasks.splice(0));
    return response;
  }
  return { request, env, edge, kv, fetch };
}

test("only accepts public image paths with a known variant", async t => {
  const { request, fetch } = setup(t);
  for (const route of ["/api/files/example", "/api/student/admission/photo", path + "?token=x",
    path + "?size=card&size=full", path + "/extra"]) {
    assert.equal((await request(route)).status, 404);
  }
  assert.equal((await request(path, "POST")).status, 405);
  assert.equal(fetch.mock.callCount(), 0);
});

test("edge and KV distinguish variants and retain the original expiry", async t => {
  const { request, edge, kv, fetch } = setup(t);
  for (const [route, expected] of [[path, "full"], [path + "?size=card", "card"]]) {
    assert.equal(await (await request(route)).text(), expected);
    assert.equal(await (await request(route)).text(), expected);
  }
  assert.equal(edge.size, 2);
  assert.equal(kv.size, 2);
  edge.clear();
  for (const entry of kv.values()) entry.metadata.until = Date.now() + 30000;
  const hit = await request(path);
  assert.equal(await hit.text(), "full");
  assert.ok(Number(hit.headers.get("cache-control").split("=")[1]) <= 30);
  assert.equal(fetch.mock.callCount(), 2);
  edge.clear();
  for (const entry of kv.values()) entry.metadata.until = Date.now() - 1;
  assert.equal((await request(path)).status, 200);
  assert.equal(fetch.mock.callCount(), 3);
});

test("KV quota failures still allow origin and edge delivery", async t => {
  const { request, env, fetch } = setup(t);
  const unavailable = async () => { throw new Error("quota exceeded"); };
  env.PHOTOS = { getWithMetadata: unavailable, put: unavailable };
  assert.equal(await (await request(path)).text(), "full");
  assert.equal(await (await request(path)).text(), "full");
  assert.equal(fetch.mock.callCount(), 1);
});

for (const [header, value] of Object.entries({
  "Cache-Control": "private, no-store", "Set-Cookie": "test", "Content-Type": "application/pdf",
  "X-RN-Public-Photo": "0",
})) {
  test("reject unsafe origin response with " + header, async t => {
    const { request, edge, kv } = setup(t, { [header]: value });
    const response = await request(path);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(edge.size + kv.size, 0);
  });
}

test("retain only the remaining lifetime of an upstream cache hit", async t => {
  const { request, kv } = setup(t, { Age: "600", "Cache-Control": "public, max-age=900" });
  const response = await request(path);
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
  assert.equal(kv.size, 1);
});

test("do not store stale origin responses", async t => {
  const { request, edge, kv } = setup(t, { Age: "86400" });
  assert.equal((await request(path)).headers.get("cache-control"), "public, max-age=0");
  assert.equal(edge.size + kv.size, 0);
});

test("legacy mode is restricted to allowlisted public IDs with expected headers", async t => {
  const { request, env, kv } = setup(t, { "X-RN-Public-Photo": null,
    "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" });
  assert.equal((await request(path)).status, 502);
  env.LEGACY_PUBLIC_IDS = path.split("/").pop();
  assert.equal((await request(path.slice(0, -1) + "0")).status, 502);
  assert.equal((await request(path)).status, 200);
  assert.equal(kv.size, 1);
});

test("legacy allowlist cannot override an explicit negative marker", async t => {
  const { request, env, kv } = setup(t, { "X-RN-Public-Photo": "0",
    "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" });
  env.LEGACY_PUBLIC_IDS = path.split("/").pop();
  assert.equal((await request(path)).status, 502);
  assert.equal(kv.size, 0);
});

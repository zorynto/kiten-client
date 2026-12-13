import { test } from "node:test";
import assert from "node:assert/strict";
import fx from "./real-responses.json" with { type: "json" };
import { adapt, createClient, cleanKey, checkBaseUrl, KitenError, describeError, OUTPUT_FIELDS, FIELD_BY_ID, needsReview } from "../src/index.ts";

// Kiten API の実測レスポンスをベースにしたテストフィクスチャを使用します。
const R = fx as Record<string, any>;
const ok = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function fake() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => t,
    sleep: async (ms: number) => { sleeps.push(ms); t += ms; },
    random: () => 0.5, // jitter factor 1.0
  };
}

test("adapt: a full-hierarchy address with an ISJ point", () => {
  const a = adapt(R.l5_isj, "東京都町田市森野6丁目");
  assert.equal(a.ok, true);
  assert.equal(a.level, 5);
  assert.equal(a.town, "森野");
  assert.equal(a.block, "6丁目");
  assert.equal(a.jisCode, "13209");
  assert.equal(a.location?.precision, "isj");
  assert.equal(a.location?.approximate, false);
  assert.ok(a.ms !== null && a.ms > 0);
});

test("adapt: a centroid point is marked approximate", () => {
  const a = adapt(R.l5_centroid, "x");
  assert.equal(a.level, 5);
  assert.equal(a.location?.precision, "centroid");
  assert.equal(a.location?.approximate, true);
});

test("adapt: lat 0 / lon 0 with matched:false is NOT a location (it would put the address off the coast of Africa)", () => {
  for (const key of ["l3_none", "l2_conflict"]) {
    const raw = R[key];
    assert.equal(raw.coordinates.lat, 0, "the fixture really carries 0,0");
    const a = adapt(raw, "x");
    assert.equal(a.location, null, key);
  }
});

test("adapt: a building name is kept", () => {
  const a = adapt(R.l5_building, "x");
  assert.notEqual(a.building, "");
});

test("adapt: degraded reasons are kept as notes", () => {
  assert.ok(adapt(R.l2_conflict, "x").notes.length > 0);
});

test("adapt: the two fingerprints are read (the unit's and the parcel's) and written as columns", () => {
  const a = adapt(R.l5_building, "x");
  assert.equal(a.fingerprint, R.l5_building.fingerprint);
  assert.equal(a.parcelFingerprint, R.l5_building.metadata.parcel_fingerprint);
  // they are two different keys: the unit's changes with the floor, the parcel's does not
  assert.notEqual(a.fingerprint, a.parcelFingerprint);
  assert.equal(FIELD_BY_ID.fingerprint.get(a), a.fingerprint);
  assert.equal(FIELD_BY_ID.parcelFingerprint.get(a), a.parcelFingerprint);
  // a plan without them gives an empty cell, never a guess
  const lean = adapt({ ...R.l5_building, fingerprint: "", metadata: { ...R.l5_building.metadata, parcel_fingerprint: "" } }, "x");
  assert.equal(lean.fingerprint, "");
  assert.equal(lean.parcelFingerprint, "");
  assert.equal(FIELD_BY_ID.fingerprint.get(lean), "");
});

test("adapt: not the shape this client knows", () => {
  assert.throws(() => adapt("<html>", "x"), (e: any) => e instanceof KitenError && e.code === "bad_response");
  assert.throws(() => adapt({}, "x"), (e: any) => e.code === "bad_response");
  assert.throws(() => adapt(null, "x"), (e: any) => e.code === "bad_response");
});

test("adapt: success:false is a result, not an exception", () => {
  const a = adapt({ success: false, error: "parse_failed" }, "長野県軽井沢町大字軽井沢");
  assert.equal(a.ok, false);
  assert.equal(a.level, null);
  assert.equal(a.location, null);
  assert.equal(needsReview(a), true);
});

test("fields: what each add-on writes for a failed point", () => {
  const a = adapt(R.l3_none, "x");
  const v = (id: any) => FIELD_BY_ID[id as keyof typeof FIELD_BY_ID].get(a);
  assert.equal(v("lat"), null);
  assert.equal(v("lon"), null);
  assert.equal(v("precision"), "");
  assert.equal(v("level"), "L3");
  assert.equal(v("review"), "要確認");
  assert.match(String(v("reason")), /町字/);
  const b = adapt(R.l5_isj, "x");
  assert.equal(FIELD_BY_ID.review.get(b), "");
  assert.equal(typeof FIELD_BY_ID.lat.get(b), "number");
  assert.equal(FIELD_BY_ID.approx.get(adapt(R.l5_centroid, "x")), "代表点");
  assert.equal(new Set(OUTPUT_FIELDS.map((f) => f.id)).size, OUTPUT_FIELDS.length);
});

test("fields: the review threshold is a setting", () => {
  const l3 = adapt(R.l3_isj, "x");
  assert.equal(l3.level, 3);
  assert.equal(needsReview(l3), true);
  assert.equal(needsReview(l3, 3), false);
});

test("cleanKey and checkBaseUrl", () => {
  assert.equal(cleanKey('  "Bearer kiten_live_abc"\n'), "kiten_live_abc");
  assert.equal(cleanKey(undefined), "");
  assert.equal(checkBaseUrl("https://api.zorynto.com/"), "https://api.zorynto.com");
  assert.equal(checkBaseUrl("http://localhost:8080"), "http://localhost:8080");
  assert.throws(() => checkBaseUrl("http://api.zorynto.com"));
  assert.throws(() => checkBaseUrl("ftp://example.com"));
});

test("parse: sends the key and the address the way the live API was called", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const c = createClient({
    apiKey: " kiten_live_TESTONLY\n",
    fetch: (async (url: string, init: RequestInit) => { seen = { url, init }; return ok(R.l5_isj); }) as any,
    ...fake(),
  });
  const a = await c.parse("  東京都町田市森野6丁目 ");
  assert.equal(a.level, 5);
  assert.ok(seen);
  const s = seen as unknown as { url: string; init: RequestInit };
  assert.equal(s.url, "https://api.zorynto.com/v1/parse");
  assert.equal(s.init.method, "POST");
  assert.deepEqual(s.init.headers, { Authorization: "Bearer kiten_live_TESTONLY", "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(s.init.body)), { address: "東京都町田市森野6丁目" });
});

test("parse: no key, no request", async () => {
  let calls = 0;
  const c = createClient({ apiKey: "  ", fetch: (async () => { calls++; return ok({}); }) as any, ...fake() });
  await assert.rejects(c.parse("x"), (e: any) => e.code === "no_key");
  assert.equal(calls, 0);
});

test("parse: keyless sends no Authorization header (the transport adds the key)", async () => {
  let headers: any = null;
  const c = createClient({ apiKey: "", keyless: true, fetch: (async (_u: string, init: RequestInit) => { headers = init.headers; return ok(R.l5_isj); }) as any, ...fake() });
  await c.parse("x");
  assert.deepEqual(headers, { "Content-Type": "application/json" });
});

test("parse: 401, 402 and 403 are not retried", async () => {
  for (const [status, code] of [[401, "auth"], [402, "quota"], [403, "forbidden"], [400, "bad_request"]] as const) {
    let calls = 0;
    const f = fake();
    const c = createClient({ apiKey: "k", fetch: (async () => { calls++; return ok({}, status); }) as any, ...f });
    await assert.rejects(c.parse("x"), (e: any) => e.code === code && e.status === status);
    assert.equal(calls, 1, String(status));
    assert.equal(f.sleeps.length, 0);
  }
});

test("parse: 429 waits for retry_after and then succeeds", async () => {
  let calls = 0;
  const f = fake();
  const c = createClient({
    apiKey: "k", ...f,
    fetch: (async () => (++calls < 3 ? ok({ retry_after: 1 }, 429) : ok(R.l5_isj))) as any,
  });
  const a = await c.parse("x");
  assert.equal(a.level, 5);
  assert.equal(calls, 3);
  assert.equal(f.sleeps.filter((s) => s === 1000).length, 2, "two waits of 1 s (random() = 0.5 → factor 1.0)");
});

test("parse: Retry-After header is honoured; 503 is retried; gives up after maxRetries", async () => {
  let calls = 0;
  const f = fake();
  const c = createClient({ apiKey: "k", maxRetries: 2, ...f, fetch: (async () => { calls++; return ok({}, 503, { "retry-after": "2" }); }) as any });
  await assert.rejects(c.parse("x"), (e: any) => e.code === "busy");
  assert.equal(calls, 3);
  assert.deepEqual(f.sleeps.filter((s) => s === 2000).length, 2);
});

test("parse: a network failure is retried, then reported", async () => {
  let calls = 0;
  const c = createClient({ apiKey: "k", maxRetries: 1, ...fake(), fetch: (async () => { calls++; throw new TypeError("fetch failed"); }) as any });
  await assert.rejects(c.parse("x"), (e: any) => e.code === "network");
  assert.equal(calls, 2);
});

test("parse: an answer that is not JSON, or not the known shape", async () => {
  const c1 = createClient({ apiKey: "k", ...fake(), fetch: (async () => new Response("<html>", { status: 200 })) as any });
  await assert.rejects(c1.parse("x"), (e: any) => e.code === "bad_response");
  const c2 = createClient({ apiKey: "k", ...fake(), fetch: (async () => ok({ hello: 1 })) as any });
  await assert.rejects(c2.parse("x"), (e: any) => e.code === "bad_response");
});

test("rate limiter: never more than rps starts in one second", async () => {
  const f = fake();
  const starts: number[] = [];
  const c = createClient({ apiKey: "k", rps: 2, ...f, fetch: (async () => { starts.push(f.now()); return ok(R.l5_isj); }) as any });
  for (let i = 0; i < 6; i++) await c.parse(`住所${i}`);
  for (let i = 2; i < starts.length; i++) assert.ok((starts[i] as number) - (starts[i - 2] as number) >= 1000, `start ${i}`);
});

test("parseMany: the same text is sent once, blanks are never sent, order is kept", async () => {
  const sent: string[] = [];
  const c = createClient({
    apiKey: "k", rps: 50, ...fake(),
    fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body)).address); return ok(R.l5_isj); }) as any,
  });
  const progress: number[] = [];
  const out = await c.parseMany(["A", "", "B", "A", "  ", "B "], { onProgress: (d) => progress.push(d) });
  assert.deepEqual(out.map((o) => o.status), ["ok", "empty", "ok", "ok", "empty", "ok"]);
  assert.deepEqual(out.map((o) => o.input), ["A", "", "B", "A", "  ", "B "]);
  assert.deepEqual(sent.sort(), ["A", "B"]);
  assert.equal(progress.at(-1), 6);
});

test("parseMany: a monthly-limit error stops the run, what was already done is kept", async () => {
  let n = 0;
  const c = createClient({
    apiKey: "k", rps: 50, ...fake(),
    fetch: (async () => (++n <= 2 ? ok(R.l5_isj) : ok({}, 402))) as any,
  });
  const out = await c.parseMany(["a", "b", "c", "d", "e", "f"], { concurrency: 1 });
  assert.deepEqual(out.map((o) => o.status), ["ok", "ok", "error", "stopped", "stopped", "stopped"]);
  const e = (out[3] as any).error as KitenError;
  assert.equal(e.code, "quota");
  assert.match(describeError(e), /上限/);
  assert.equal(n, 3, "nothing is sent after the 402");
});

test("parseMany: one bad address does not stop the others", async () => {
  const c = createClient({
    apiKey: "k", rps: 50, ...fake(),
    fetch: (async (_u: string, init: RequestInit) => (JSON.parse(String(init.body)).address === "bad" ? ok({}, 400) : ok(R.l5_isj))) as any,
  });
  const out = await c.parseMany(["a", "bad", "c"], { concurrency: 1 });
  assert.deepEqual(out.map((o) => o.status), ["ok", "error", "ok"]);
});

test("parseMany: cancel", async () => {
  const ctl = new AbortController();
  let n = 0;
  const c = createClient({
    apiKey: "k", rps: 50, ...fake(),
    fetch: (async () => { if (++n === 2) ctl.abort(); return ok(R.l5_isj); }) as any,
  });
  const out = await c.parseMany(["a", "b", "c", "d"], { concurrency: 1, signal: ctl.signal });
  assert.equal(out[0]?.status, "ok");
  assert.equal(out[3]?.status, "stopped");
  assert.equal((out[3] as any).error.code, "aborted");
});

test("every error code has a Japanese message and none says 'あなた'", () => {
  const codes = ["no_key", "bad_request", "auth", "quota", "forbidden", "not_found", "rate", "busy", "server", "timeout", "aborted", "network", "bad_response"] as const;
  for (const code of codes) {
    const m = describeError({ code });
    assert.ok(m.length > 5, code);
    assert.ok(!m.includes("あなた") && !m.includes("!") && !m.includes("！"), code);
  }
});

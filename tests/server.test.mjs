import assert from "node:assert/strict";
const R = new URL("../netlify", import.meta.url).pathname;
process.env.SUPABASE_URL = "https://sb.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.APP_SECRET = "x".repeat(40);
process.env.CLOUDINARY_CLOUD_NAME = "democloud";
process.env.CLOUDINARY_API_KEY = "k"; process.env.CLOUDINARY_API_SECRET = "s";
process.env.ANTHROPIC_API_KEY = "ak"; process.env.APP_URL = "https://app.test";
process.env.META_APP_ID = "123"; process.env.META_APP_SECRET = "sec";

/* ---------- Supabase falso em memória ---------- */
const db = { profiles: [], social_accounts: [], posts: [] };
const sessions = { tokenA: { id: "aaaaaaaa-0000-0000-0000-000000000001", email: "a@x.pt" }, tokenB: { id: "bbbbbbbb-0000-0000-0000-000000000002", email: "b@x.pt" } };
const A = sessions.tokenA.id, B = sessions.tokenB.id;
let idc = 0;
const deleted = [];
function mkProfile(id, extra = {}) { return { user_id: id, business: {}, publish_days: [2, 4, 6], publish_hour: 11, auto_approve: false, timezone: "Europe/Lisbon", plan: "trial", plan_expires_at: null, period_start: "2026-12-01", ai_used: 0, posts_used: 0, ...extra }; }
function match(row, q) {
  for (const [k, v] of q) {
    if (["order", "limit", "select", "on_conflict"].includes(k)) continue;
    const [op, ...rest] = v.split("."); const val = rest.join(".");
    const cur = row[k];
    if (op === "eq" && String(cur) !== val) return false;
    if (op === "lte" && !(Date.parse(cur) <= Date.parse(val))) return false;
    if (op === "in" && !val.slice(1, -1).split(",").includes(String(cur))) return false;
  }
  return true;
}
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = new URL(url);
  calls.push({ url: url.href, method: init.method || "GET" });
  const ok = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  if (url.host === "sb.test") {
    if (url.pathname === "/auth/v1/user") {
      const t = (init.headers.authorization || "").replace("Bearer ", "");
      return sessions[t] ? ok(sessions[t]) : ok({ message: "bad" }, 401);
    }
    if (url.pathname.startsWith("/auth/v1/admin/users/")) { deleted.push(url.pathname.split("/").pop()); return ok({}); }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.split("/").pop(); const a = JSON.parse(init.body);
      const p = db.profiles.find((x) => x.user_id === a.p_user);
      if (name === "consume_quota") { const f = a.p_kind === "ai" ? "ai_used" : "posts_used"; if (p[f] >= a.p_limit) return ok(false); p[f]++; return ok(true); }
      if (name === "refund_post") { p.posts_used = Math.max(0, p.posts_used - 1); return ok(null); }
      if (name === "refund_ai") { p.ai_used = Math.max(0, p.ai_used - 1); return ok(null); }
    }
    const table = url.pathname.replace("/rest/v1/", ""); const rows = db[table];
    const q = [...url.searchParams.entries()];
    const method = init.method || "GET"; const body = init.body ? JSON.parse(init.body) : null;
    if (method === "GET") {
      let out = rows.filter((r) => match(r, q));
      const ord = url.searchParams.get("order");
      if (ord) { const [f, dir] = ord.split("."); out = out.sort((x, y) => (String(x[f]) < String(y[f]) ? -1 : 1) * (dir === "desc" ? -1 : 1)); }
      const lim = url.searchParams.get("limit"); if (lim) out = out.slice(0, Number(lim));
      return ok(out);
    }
    if (method === "POST") {
      if (url.searchParams.get("on_conflict")) { const i = rows.findIndex((r) => r.user_id === body.user_id); if (i >= 0) rows[i] = { ...rows[i], ...body }; else rows.push(body); return ok([body]); }
      const row = { id: table === "posts" ? `00000000-0000-0000-0000-${String(++idc).padStart(12, "0")}` : undefined, status: "queued", attempts: 0, ...body }; rows.push(row); return ok([row]);
    }
    if (method === "PATCH") { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, body)); return ok(hit); }
    if (method === "DELETE") { const keep = rows.filter((r) => !match(r, q)); rows.length = 0; rows.push(...keep); return ok(null); }
  }
  if (url.host === "api.anthropic.com") {
    if (globalThis.anthropicFail) return ok({}, 500);
    return ok({ content: [{ type: "text", text: JSON.stringify({ nicho: "Motas", legenda: "Legenda de teste. Orçamento pelo WhatsApp.", hashtags: "#a #b", edicao: { brilho: 5, contraste: 10, saturacao: 8, estilo: "Cor realçada" } }) }] });
  }
  if (url.host === "api.cloudinary.com") {
    globalThis.cloudDeletes = (globalThis.cloudDeletes || []);
    globalThis.cloudDeletes.push(url.pathname + url.search);
    assert.match(init.headers.authorization, /^Basic /);
    return ok({ deleted: {}, partial: false });
  }
  if (url.host === "graph.facebook.com") return globalThis.graphHandler(url, init);
  throw new Error("fetch inesperado " + url.href);
};

const load = (p) => import(`${R}/${p}?t=${Math.random()}`).then((m) => m.default ?? m);
const req = (path, { method = "GET", token, body, headers = {} } = {}) =>
  new Request(`https://app.test${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
const body = async (r) => r.json();

/* ---------- 1. horários ---------- */
const { nextSlot } = await import(`${R}/lib/slots.mjs`);
{
  const toIso = (ms) => new Date(ms).toISOString();
  // terça 2026-12-08 11:00 em Lisboa (inverno, UTC+0)
  assert.equal(toIso(nextSlot(Date.parse("2026-12-07T15:00:00Z"), [2, 4, 6], 11)), "2026-12-08T11:00:00.000Z");
  // verão (UTC+1): terça 2026-07-14 11:00 Lisboa = 10:00Z
  assert.equal(toIso(nextSlot(Date.parse("2026-07-10T12:00:00Z"), [2], 11)), "2026-07-14T10:00:00.000Z");
  // exatamente à hora: passa para o seguinte
  assert.equal(toIso(nextSlot(Date.parse("2026-12-08T11:00:00Z"), [2, 4], 11)), "2026-12-10T11:00:00.000Z");
  // dia de mudança de hora (29 mar 2026, domingo): 11:00 já é UTC+1
  assert.equal(toIso(nextSlot(Date.parse("2026-03-28T20:00:00Z"), [0], 11)), "2026-03-29T10:00:00.000Z");
  assert.throws(() => nextSlot(0, [], 11));
}
/* ---------- 2. segredos ---------- */
const sec = await import(`${R}/lib/secrets.mjs`);
{
  assert.equal(sec.decrypt(sec.encrypt("token-secreto")), "token-secreto");
  assert.notEqual(sec.encrypt("a"), sec.encrypt("a"));
  assert.equal(sec.verifyState(sec.signState(A)), A);
  assert.equal(sec.verifyState(sec.signState(A, -1000)), null);
  const st = sec.signState(A); assert.equal(sec.verifyState(st.slice(0, -2) + "xx"), null);
  assert.equal(sec.verifyState("lixo"), null);
}
/* ---------- 3. autenticação ---------- */
db.profiles.push(mkProfile(A), mkProfile(B));
const profile = await load("functions/profile.mjs");
{
  assert.equal((await profile(req("/api/profile"))).status, 401);
  assert.equal((await profile(req("/api/profile", { token: "mau" }))).status, 401);
  const r = await profile(req("/api/profile", { token: "tokenA" })); assert.equal(r.status, 200);
  const d = await body(r); assert.equal(d.plan.id, "trial"); assert.equal(d.connection.connected, false);
  const put = await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { business: { nome: "Declac", nichos: ["Motas", ""], maxFrases: 99 }, publishDays: [4, 2, 2, 9], publishHour: 30 } }));
  const pd = await body(put); assert.deepEqual(pd.profile.publishDays, [2, 4]); assert.equal(pd.profile.publishHour, 23);
  assert.deepEqual(pd.profile.business.nichos, ["Motas"]); assert.equal(pd.profile.business.maxFrases, 8);
  await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { publishHour: 11, publishDays: [2, 4, 6] } }));
  assert.equal((await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { publishDays: [] } }))).status, 400);
  // B não vê o perfil de A
  assert.equal((await body(await profile(req("/api/profile", { token: "tokenB" })))).profile.business.nome, undefined);
}
/* ---------- 4. upload assinado por pasta ---------- */
{
  const sign = await load("functions/sign-upload.mjs");
  const d = await body(await sign(req("/api/sign-upload", { method: "POST", token: "tokenA", body: {} })));
  assert.equal(d.folder, `no-ar/${A}`); assert.ok(!JSON.stringify(d).includes('"s"')); assert.equal(d.signature.length, 40);
  assert.equal((await sign(req("/api/sign-upload", { method: "POST", body: {} }))).status, 401);
  db.profiles[0].ai_used = 15;
  assert.equal((await sign(req("/api/sign-upload", { method: "POST", token: "tokenA", body: {} }))).status, 402, "sem análises restantes não há uploads");
  db.profiles[0].ai_used = 0;
}
/* ---------- 5. analisar ---------- */
const analyze = await load("functions/analyze.mjs");
const urlA = `https://res.cloudinary.com/democloud/image/upload/c_limit,w_1000/no-ar/${A}/x.jpg`;
{
  const post = (token, b) => analyze(req("/api/analyze", { method: "POST", token, body: b }));
  assert.equal((await post("tokenA", { imageUrl: `https://res.cloudinary.com/democloud/image/upload/no-ar/${B}/x.jpg` })).status, 400); // pasta de outro
  assert.equal((await post("tokenB", { imageUrl: `https://res.cloudinary.com/democloud/image/upload/no-ar/${B}/x.jpg` })).status, 400); // B sem perfil/nome
  const ok = await post("tokenA", { imageUrl: urlA }); assert.equal(ok.status, 200);
  const d = await body(ok); assert.equal(d.nicho, "Motas"); assert.equal(d.hashtags, "#a #b");
  assert.equal(db.profiles[0].ai_used, 1);
  globalThis.anthropicFail = true; assert.equal((await post("tokenA", { imageUrl: urlA })).status, 502); globalThis.anthropicFail = false;
  assert.equal(db.profiles[0].ai_used, 1, "devolveu a unidade quando a IA falhou");
  db.profiles[0].ai_used = 15; assert.equal((await post("tokenA", { imageUrl: urlA })).status, 402); db.profiles[0].ai_used = 1;
}
/* ---------- 6. pôr na fila ---------- */
const enqueue = await load("functions/enqueue.mjs");
const finalA = `https://res.cloudinary.com/democloud/image/upload/ar_4:5,c_fill/no-ar/${A}/x.jpg`;
const mk = (token, o = {}) => enqueue(req("/api/enqueue", { method: "POST", token, body: { tipo: "Foto", url: finalA, legenda: "Olá", hashtags: "#moto", nicho: "Motas", ...o } }));
{
  assert.equal((await mk("tokenA")).status, 409, "sem Instagram ligado");
  db.social_accounts.push({ user_id: A, fb_page_id: "P1", page_name: "Declac", ig_user_id: "IG1", ig_username: "declac.pt", token_enc: sec.encrypt("PAGE-TOKEN"), needs_reconnect: false });
  assert.equal((await mk("tokenA", { url: `https://res.cloudinary.com/democloud/image/upload/no-ar/${B}/x.jpg` })).status, 400);
  assert.equal((await mk("tokenA", { url: "https://evil.com/x.jpg" })).status, 400);
  assert.equal((await mk("tokenA", { tipo: "Vídeo" })).status, 400); // extensão errada
  assert.equal((await mk("tokenA", { legenda: "  " })).status, 400);
  const r1 = await body(await mk("tokenA")); const r2 = await body(await mk("tokenA"));
  assert.ok(Date.parse(r2.publishAt) > Date.parse(r1.publishAt), "segundo post fica num horário posterior");
  const dow = new Date(r1.publishAt).getUTCDay(); assert.ok([2, 4, 6].includes(dow));
  assert.equal(db.profiles[0].posts_used, 2);
  for (let i = 0; i < 3; i++) assert.equal((await mk("tokenA")).status, 200);
  assert.equal((await mk("tokenA")).status, 402, "limite do teste gratuito (5)");
  assert.equal(db.posts.length, 5);
  // expirado
  db.profiles[0].plan = "pro"; db.profiles[0].plan_expires_at = "2020-01-01T00:00:00Z";
  assert.equal((await mk("tokenA")).status, 402);
  db.profiles[0].plan = "trial"; db.profiles[0].plan_expires_at = null;
}
/* ---------- 7. listar e cancelar ---------- */
const queue = await load("functions/queue.mjs");
{
  const list = await body(await queue(req("/api/queue", { token: "tokenA" }))); assert.equal(list.posts.length, 5);
  assert.equal((await body(await queue(req("/api/queue", { token: "tokenB" })))).posts.length, 0);
  const id = list.posts[0].id;
  assert.equal((await queue(req("/api/queue", { method: "POST", token: "tokenB", body: { id } }))).status, 409, "B não cancela posts de A");
  assert.equal((await queue(req("/api/queue", { method: "POST", token: "tokenA", body: { id } }))).status, 200);
  assert.equal(db.profiles[0].posts_used, 4);
  assert.equal((await queue(req("/api/queue", { method: "POST", token: "tokenA", body: { id } }))).status, 409);
  assert.equal((await queue(req("/api/queue", { method: "POST", token: "tokenA", body: { id: "x" } }))).status, 400);
}
/* ---------- 8. publicador ---------- */
const { runDue } = await import(`${R}/lib/publisher.mjs`);
const noSleep = () => Promise.resolve();
const graphLog = [];
function setGraph(h) { globalThis.graphHandler = async (url, init) => { graphLog.push(`${init?.method || "GET"} ${url.pathname}`); return h(url, init); }; }
const gok = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
{
  // foto: container, FINISHED, publish, facebook
  db.posts.length = 0;
  const past = new Date(Date.now() - 60000).toISOString();
  db.posts.push({ id: "p1", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "#h", publish_at: past, status: "queued", attempts: 0 });
  setGraph((url, init) => {
    if (url.pathname.endsWith("/IG1/media")) { assert.ok(String(init.body).includes("image_url")); assert.ok(String(init.body).includes("PAGE-TOKEN")); return gok({ id: "C1" }); }
    if (url.pathname.endsWith("/C1")) return gok({ status_code: "FINISHED" });
    if (url.pathname.endsWith("/IG1/media_publish")) return gok({ id: "M1" });
    if (url.pathname.endsWith("/P1/photos")) return gok({ id: "F1" });
    throw new Error("graph inesperado " + url.pathname);
  });
  const s = await runDue({ sleep: noSleep });
  assert.deepEqual(s, { started: 1, published: 1, failed: 0 });
  assert.equal(db.posts[0].status, "published"); assert.equal(db.posts[0].ig_media_id, "M1"); assert.equal(db.posts[0].fb_post_id, "F1");
  // não republica
  assert.deepEqual(await runDue({ sleep: noSleep }), { started: 0, published: 0, failed: 0 });

  // vídeo: duas fases (Reel demora a processar)
  db.posts.length = 0; graphLog.length = 0;
  db.posts.push({ id: "p2", user_id: A, tipo: "Vídeo", url: finalA.replace(".jpg", ".mp4"), legenda: "L", hashtags: "", publish_at: past, status: "queued", attempts: 0 });
  let phase = "IN_PROGRESS";
  setGraph((url, init) => {
    if (url.pathname.endsWith("/IG1/media")) { const b = String(init.body); assert.ok(b.includes("REELS") && b.includes("share_to_feed=true")); return gok({ id: "C2" }); }
    if (url.pathname.endsWith("/C2")) return gok({ status_code: phase });
    if (url.pathname.endsWith("/IG1/media_publish")) return gok({ id: "M2" });
    if (url.pathname.endsWith("/P1/videos")) return gok({ id: "F2" });
    throw new Error("graph inesperado " + url.pathname);
  });
  assert.deepEqual(await runDue({ sleep: noSleep }), { started: 1, published: 0, failed: 0 });
  assert.equal(db.posts[0].status, "processing");
  phase = "FINISHED";
  assert.deepEqual(await runDue({ sleep: noSleep }), { started: 0, published: 1, failed: 0 });
  assert.equal(db.posts[0].status, "published");

  // Facebook falha mas Instagram sai
  db.posts.length = 0;
  db.posts.push({ id: "p3", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "", publish_at: past, status: "queued", attempts: 0 });
  setGraph((url) => {
    if (url.pathname.endsWith("/IG1/media")) return gok({ id: "C3" });
    if (url.pathname.endsWith("/C3")) return gok({ status_code: "FINISHED" });
    if (url.pathname.endsWith("/IG1/media_publish")) return gok({ id: "M3" });
    return gok({ error: { message: "sem permissão", code: 200 } }, 400);
  });
  await runDue({ sleep: noSleep });
  assert.equal(db.posts[0].status, "published"); assert.match(db.posts[0].error, /Facebook falhou/);

  // erro temporário → volta à fila; ao fim de 3 tentativas falha e devolve a quota
  db.posts.length = 0; db.profiles[0].posts_used = 3;
  db.posts.push({ id: "p4", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "", publish_at: past, status: "queued", attempts: 0 });
  setGraph(() => gok({ error: { message: "erro temporário", code: 2 } }, 500));
  await runDue({ sleep: noSleep });
  assert.equal(db.posts[0].status, "queued"); assert.ok(Date.parse(db.posts[0].publish_at) > Date.now() + 25 * 60000);
  db.posts[0].publish_at = past; db.posts[0].attempts = 2;
  await runDue({ sleep: noSleep });
  assert.equal(db.posts[0].status, "failed"); assert.equal(db.profiles[0].posts_used, 2);

  // token expirado (190) → falha logo e pede nova ligação
  db.posts.length = 0;
  db.posts.push({ id: "p5", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "", publish_at: past, status: "queued", attempts: 0 });
  setGraph(() => gok({ error: { message: "token inválido", code: 190 } }, 400));
  await runDue({ sleep: noSleep });
  assert.equal(db.posts[0].status, "failed"); assert.equal(db.social_accounts[0].needs_reconnect, true);
  // com a conta marcada, novos posts falham sem chamar a Meta
  db.posts.push({ id: "p6", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "", publish_at: past, status: "queued", attempts: 0 });
  graphLog.length = 0; await runDue({ sleep: noSleep });
  assert.equal(db.posts[1].status, "failed"); assert.equal(graphLog.length, 0);
  db.social_accounts[0].needs_reconnect = false;

  // posts futuros não saem
  db.posts.length = 0;
  db.posts.push({ id: "p7", user_id: A, tipo: "Foto", url: finalA, legenda: "L", hashtags: "", publish_at: new Date(Date.now() + 3600000).toISOString(), status: "queued", attempts: 0 });
  assert.deepEqual(await runDue({ sleep: noSleep }), { started: 0, published: 0, failed: 0 });
}
/* ---------- 9. ligação à Meta ---------- */
{
  const connect = await load("functions/meta-connect.mjs");
  const d = await body(await connect(req("/api/meta-connect", { method: "POST", token: "tokenA", body: {} })));
  const u = new URL(d.url); assert.equal(u.searchParams.get("client_id"), "123");
  assert.equal(u.searchParams.get("redirect_uri"), "https://app.test/api/meta-callback");
  assert.match(u.searchParams.get("scope"), /instagram_content_publish/);
  assert.equal(sec.verifyState(u.searchParams.get("state")), A);

  const cb = await load("functions/meta-callback.mjs");
  const go = (qs) => cb(new Request(`https://app.test/api/meta-callback?${qs}`));
  assert.equal((await go("code=1&state=lixo")).headers.get("location"), "https://app.test/?meta=sessao");
  assert.equal((await go("error=access_denied")).headers.get("location"), "https://app.test/?meta=cancelado");
  const state = sec.signState(B);
  setGraph((url) => {
    if (url.pathname.endsWith("/oauth/access_token")) return gok({ access_token: url.searchParams.get("grant_type") ? "LONG" : "SHORT" });
    if (url.pathname.endsWith("/me/accounts")) return gok({ data: [{ id: "PX", name: "Sem IG", access_token: "t0" }, { id: "P9", name: "Loja B", access_token: "PT9", instagram_business_account: { id: "IG9", username: "lojab" } }] });
    throw new Error("graph " + url.pathname);
  });
  assert.equal((await go(`code=abc&state=${state}`)).headers.get("location"), "https://app.test/?meta=ok");
  const acc = db.social_accounts.find((x) => x.user_id === B);
  assert.equal(acc.ig_user_id, "IG9"); assert.notEqual(acc.token_enc, "PT9"); assert.equal(sec.decrypt(acc.token_enc), "PT9");
  setGraph(() => gok({ data: [{ id: "PX", name: "x", access_token: "t" }] }));
  const s2 = sec.signState(A);
  setGraph((url) => url.pathname.endsWith("/me/accounts") ? gok({ data: [{ id: "PX", name: "x", access_token: "t" }] }) : gok({ access_token: "T" }));
  assert.equal((await go(`code=abc&state=${s2}`)).headers.get("location"), "https://app.test/?meta=sem-instagram");

  const dis = await load("functions/meta-disconnect.mjs");
  assert.equal((await dis(req("/api/meta-disconnect", { method: "POST", token: "tokenB", body: {} }))).status, 200);
  assert.ok(!db.social_accounts.some((x) => x.user_id === B));
}
/* ---------- 10. apagar conta ---------- */
{
  const del = await load("functions/delete-account.mjs");
  assert.equal((await del(req("/api/delete-account", { method: "POST", token: "tokenB", body: {} }))).status, 400);
  assert.equal((await del(req("/api/delete-account", { method: "POST", token: "tokenB", body: { confirm: "APAGAR" } }))).status, 200);
  assert.deepEqual(deleted, [B]);
  assert.equal(globalThis.cloudDeletes.length, 2);
  assert.ok(globalThis.cloudDeletes[0].includes(encodeURIComponent(`no-ar/${B}/`)) && globalThis.cloudDeletes[0].includes("/resources/image/upload"));
  assert.ok(globalThis.cloudDeletes[1].includes("/resources/video/upload"));
}
console.log("TODOS OS TESTES MULTI-UTILIZADOR PASSARAM");

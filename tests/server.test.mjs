import assert from "node:assert/strict";
const R = new URL("../netlify", import.meta.url).pathname;
process.env.SUPABASE_URL = "https://sb.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.APP_SECRET = "x".repeat(40);
process.env.CLOUDINARY_CLOUD_NAME = "democloud";
process.env.CLOUDINARY_API_KEY = "k"; process.env.CLOUDINARY_API_SECRET = "s";
process.env.ANTHROPIC_API_KEY = "ak"; process.env.APP_URL = "https://app.test";
process.env.META_APP_ID = "123"; process.env.META_APP_SECRET = "sec";
process.env.INSTAGRAM_CONFIG_ID = "cfg123";
process.env.TIKTOK_CLIENT_KEY = "tk"; process.env.TIKTOK_CLIENT_SECRET = "tsec";

/* ---------- Supabase falso em memória ---------- */
const db = { profiles: [], social_accounts: [], instagram_accounts: [], tiktok_accounts: [], posts: [] };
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
  if (url.host === "open.tiktokapis.com") return globalThis.tiktokHandler(url, init);
  if (url.host === "upload.tiktok.test") return globalThis.tiktokUpload(url, init);
  if (url.host === "res.cloudinary.com") return new Response(new Uint8Array(2048), { status: 200 });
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
  assert.equal(toIso(nextSlot(Date.parse("2026-12-07T15:00:00Z"), [2, 4, 6], 11, "Europe/Lisbon", 30)), "2026-12-08T11:30:00.000Z");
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
  const d = await body(r); assert.equal(d.plan.id, "trial"); assert.equal(d.connections.instagram.connected, false); assert.equal(d.connections.tiktok.connected, false); assert.deepEqual(d.profile.networks, { instagram: true, facebook: true, tiktok: false });
  const put = await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { business: { nome: "Declac", nichos: ["Motas", ""], maxFrases: 99 }, publishDays: [4, 2, 2, 9], publishHour: 30 } }));
  const pd = await body(put); assert.deepEqual(pd.profile.publishDays, [2, 4]); assert.equal(pd.profile.publishHour, 23);
  assert.deepEqual(pd.profile.business.nichos, ["Motas"]); assert.equal(pd.profile.business.maxFrases, 8);
  await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { publishHour: 11, publishDays: [2, 4, 6] } }));
  assert.equal((await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { publishDays: [] } }))).status, 400);
  const tp = await body(await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { templates: [{ id: "a", name: "Motas", nome: "Declac", publishDays: [1], publishHour: 9 }, { id: "b", name: "Industrial", nome: "Declac CNC", publishDays: [3, 5], publishHour: 14, publishMinute: 45, autoApprove: true }], activeTemplate: "b" } })));
  assert.equal(tp.profile.business.nome, "Declac CNC"); assert.equal(tp.profile.business.templates.length, 2); assert.equal(tp.profile.business.activeTemplate, "b");
  assert.deepEqual(tp.profile.publishDays, [3, 5]); assert.equal(tp.profile.publishHour, 14); assert.equal(tp.profile.publishMinute, 45); assert.equal(tp.profile.autoApprove, true);
  assert.equal((await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { templates: [] } }))).status, 400);
  await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { business: { nome: "Declac", nichos: ["Motas"], maxFrases: 8 }, publishHour: 11, publishDays: [2, 4, 6], autoApprove: false } }));
  const nets = await body(await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { networks: { instagram: 1, tiktok: true, lixo: true } } })));
  assert.deepEqual(nets.profile.networks, { instagram: true, facebook: false, tiktok: true });
  await profile(req("/api/profile", { method: "PUT", token: "tokenA", body: { networks: { instagram: true, facebook: true, tiktok: false } } }));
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
  db.instagram_accounts.push({ user_id: A, ig_user_id: "IGD", username: "x", token_enc: "x", needs_reconnect: false });
  const rd = await mk("tokenA"); assert.equal(rd.status, 200, "Instagram pelo login unificado"); assert.deepEqual((await body(rd)).networks, ["instagram"]);
  const soon = new Date(Date.now() + 3 * 3600000).toISOString();
  const rc = await mk("tokenA", { publishAt: soon }); assert.equal(rc.status, 200, "data escolhida"); assert.equal(Date.parse((await body(rc)).publishAt), Date.parse(soon));
  assert.equal((await mk("tokenA", { publishAt: new Date(Date.now() - 3600000).toISOString() })).status, 400, "data no passado");
  assert.equal((await mk("tokenA", { publishAt: "lixo" })).status, 400, "data inválida");
  db.instagram_accounts.length = 0; db.posts.length = 0; db.profiles[0].posts_used = 0;
  db.social_accounts.push({ user_id: A, fb_page_id: "P1", page_name: "Declac", ig_user_id: "IG1", ig_username: "declac.pt", token_enc: sec.encrypt("PAGE-TOKEN"), needs_reconnect: false });
  assert.equal((await mk("tokenA", { url: `https://res.cloudinary.com/democloud/image/upload/no-ar/${B}/x.jpg` })).status, 400);
  assert.equal((await mk("tokenA", { url: "https://evil.com/x.jpg" })).status, 400);
  assert.equal((await mk("tokenA", { tipo: "Vídeo" })).status, 400); // extensão errada
  assert.equal((await mk("tokenA", { legenda: "  " })).status, 400);
  const r1 = await body(await mk("tokenA")); const r2 = await body(await mk("tokenA"));
  assert.deepEqual(r1.networks, ["instagram", "facebook"]);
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
const past = () => new Date(Date.now() - 60000).toISOString();
const mkpost = (id, tipo, networks, extra = {}) => ({ id, user_id: A, tipo, url: tipo === "Foto" ? finalA : finalA.replace(".jpg", ".mp4"), legenda: "L", hashtags: "#h", publish_at: past(), status: "queued", attempts: 0, networks, results: {}, ...extra });
const igOk = (cid = "C1", mid = "M1") => (url) => {
  if (url.pathname.endsWith("/IG1/media")) return gok({ id: cid });
  if (url.pathname.endsWith(`/${cid}`)) return gok({ status_code: "FINISHED" });
  if (url.pathname.endsWith("/IG1/media_publish")) return gok({ id: mid });
  if (url.pathname.endsWith("/P1/photos")) return gok({ id: "F1" });
  if (url.pathname.endsWith("/P1/videos")) return gok({ id: "F2" });
  throw new Error("graph inesperado " + url.pathname);
};
const tick = () => runDue({ sleep: noSleep });
const expectSummary = (s, e) => assert.deepEqual(s, { ...{ started: 0, published: 0, failed: 0 }, ...e });
{
  // foto: Instagram e Facebook
  db.posts.length = 0; db.posts.push(mkpost("p1", "Foto", ["instagram", "facebook"]));
  setGraph((url, init) => { if (url.pathname.endsWith("/IG1/media")) { assert.ok(String(init.body).includes("image_url") && String(init.body).includes("PAGE-TOKEN")); } return igOk()(url); });
  expectSummary(await tick(), { started: 1, published: 1 });
  assert.equal(db.posts[0].status, "published"); assert.equal(db.posts[0].results.instagram.id, "M1"); assert.equal(db.posts[0].results.facebook.id, "F1"); assert.ok(db.posts[0].published_at);
  expectSummary(await tick(), {}); // não republica

  // Reel: o Facebook sai logo, o Instagram fecha na execução seguinte
  db.posts.length = 0; db.posts.push(mkpost("p2", "Vídeo", ["instagram", "facebook"]));
  let phase = "IN_PROGRESS";
  setGraph((url, init) => {
    if (url.pathname.endsWith("/IG1/media")) { const b = String(init.body); assert.ok(b.includes("REELS") && b.includes("share_to_feed=true")); return gok({ id: "C2" }); }
    if (url.pathname.endsWith("/C2")) return gok({ status_code: phase });
    return igOk("C2", "M2")(url);
  });
  expectSummary(await tick(), { started: 1 });
  assert.equal(db.posts[0].status, "processing"); assert.equal(db.posts[0].results.facebook.state, "done"); assert.equal(db.posts[0].results.instagram.state, "processing");
  phase = "FINISHED"; expectSummary(await tick(), { published: 1 });
  assert.equal(db.posts[0].status, "published"); assert.equal(graphLog.filter((l) => l.endsWith("/P1/videos")).length, 1, "Facebook não repete");

  // Facebook falha mas Instagram sai
  db.posts.length = 0; db.posts.push(mkpost("p3", "Foto", ["instagram", "facebook"]));
  setGraph((url) => url.pathname.endsWith("/P1/photos") ? gok({ error: { message: "sem permissão", code: 200 } }, 400) : igOk("C3", "M3")(url));
  await tick(); await tick(); await tick();
  assert.equal(db.posts[0].status, "published"); assert.match(db.posts[0].error, /Facebook: sem permissão/); assert.equal(db.posts[0].results.instagram.state, "done");

  // erro temporário em tudo: repete 3 vezes, falha e devolve a quota
  db.posts.length = 0; db.profiles[0].posts_used = 3; db.posts.push(mkpost("p4", "Foto", ["instagram", "facebook"]));
  setGraph(() => gok({ error: { message: "erro temporário", code: 2 } }, 500));
  await tick(); assert.equal(db.posts[0].status, "processing");
  await tick(); assert.equal(db.posts[0].status, "processing");
  expectSummary(await tick(), { failed: 1 });
  assert.equal(db.posts[0].status, "failed"); assert.equal(db.profiles[0].posts_used, 2);

  // token da Meta expirado (190): falha logo e pede nova ligação
  db.posts.length = 0; db.posts.push(mkpost("p5", "Foto", ["instagram", "facebook"]));
  setGraph(() => gok({ error: { message: "token inválido", code: 190 } }, 400));
  await tick();
  assert.equal(db.posts[0].status, "failed"); assert.equal(db.social_accounts[0].needs_reconnect, true);
  db.posts.push(mkpost("p6", "Foto", ["instagram", "facebook"])); graphLog.length = 0; await tick();
  assert.equal(db.posts[1].status, "failed"); assert.equal(graphLog.length, 0, "conta marcada: nem chama a Meta");
  db.social_accounts[0].needs_reconnect = false;

  // só Facebook (página sem Instagram)
  db.social_accounts[0].ig_user_id = null;
  db.posts.length = 0; db.posts.push(mkpost("p7", "Foto", ["facebook"])); graphLog.length = 0;
  setGraph(igOk()); expectSummary(await tick(), { started: 1, published: 1 });
  assert.deepEqual(graphLog, ["POST /v23.0/P1/photos"]);
  db.posts.length = 0; db.posts.push(mkpost("p7b", "Foto", ["instagram"])); expectSummary(await tick(), { started: 1, failed: 1 });
  assert.match(db.posts[0].error, /Instagram não ligado/);
  db.social_accounts[0].ig_user_id = "IG1";

  // TikTok
  const ttRow = (extra = {}) => ({ user_id: A, open_id: "OID", display_name: "decla", access_enc: sec.encrypt("TT-ACCESS"), refresh_enc: sec.encrypt("TT-REFRESH"), access_expires_at: new Date(Date.now() + 3600000).toISOString(), refresh_expires_at: new Date(Date.now() + 86400000 * 300).toISOString(), needs_reconnect: false, ...extra });
  db.tiktok_accounts.push(ttRow());
  const ttLog = []; let ttStatus = "PROCESSING_UPLOAD"; let ttOptions = ["SELF_ONLY"]; let uploaded;
  globalThis.tiktokUpload = async (url, init) => { uploaded = init; return new Response("", { status: 201 }); };
  globalThis.tiktokHandler = async (url, init) => {
    ttLog.push(url.pathname);
    const tk = String(init.headers?.authorization || "");
    if (url.pathname === "/v2/post/publish/creator_info/query/") { assert.equal(tk, "Bearer TT-ACCESS"); return gok({ data: { privacy_level_options: ttOptions }, error: { code: "ok" } }); }
    if (url.pathname === "/v2/post/publish/video/init/") {
      const b = JSON.parse(init.body);
      assert.equal(b.source_info.source, "FILE_UPLOAD"); assert.equal(b.source_info.video_size, 2048); assert.equal(b.source_info.total_chunk_count, 1);
      assert.equal(b.post_info.privacy_level, ttOptions.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : "SELF_ONLY");
      assert.ok(b.post_info.title.includes("L") && b.post_info.title.includes("#h"));
      return gok({ data: { publish_id: "v_pub_1", upload_url: "https://upload.tiktok.test/x" }, error: { code: "ok" } });
    }
    if (url.pathname === "/v2/post/publish/status/fetch/") return gok({ data: { status: ttStatus }, error: { code: "ok" } });
    if (url.pathname === "/v2/oauth/token/") return globalThis.tiktokToken(init);
    throw new Error("tiktok inesperado " + url.pathname);
  };
  db.posts.length = 0; db.posts.push(mkpost("t1", "Vídeo", ["tiktok"]));
  expectSummary(await tick(), { started: 1 });
  assert.equal(db.posts[0].results.tiktok.state, "processing");
  assert.equal(uploaded.headers["content-range"], "bytes 0-2047/2048"); assert.equal(uploaded.headers["content-type"], "video/mp4");
  ttStatus = "PUBLISH_COMPLETE"; expectSummary(await tick(), { published: 1 });
  assert.equal(db.posts[0].status, "published"); assert.equal(db.posts[0].results.tiktok.id, "v_pub_1");

  // se o TikTok deixar público, usa público
  ttOptions = ["PUBLIC_TO_EVERYONE", "SELF_ONLY"]; ttStatus = "PUBLISH_COMPLETE";
  db.posts.length = 0; db.posts.push(mkpost("t1b", "Vídeo", ["tiktok"])); await tick(); await tick();
  assert.equal(db.posts[0].status, "published"); ttOptions = ["SELF_ONLY"];

  // foto no TikTok: ignorada (falha o post se for a única rede, publica se houver outra)
  db.posts.length = 0; db.posts.push(mkpost("t2", "Foto", ["tiktok"]));
  expectSummary(await tick(), { started: 1, failed: 1 }); assert.match(db.posts[0].error, /só aceita vídeos/);
  db.posts.length = 0; db.posts.push(mkpost("t3", "Foto", ["instagram", "tiktok"])); setGraph(igOk("C9", "M9"));
  expectSummary(await tick(), { started: 1, published: 1 }); assert.equal(db.posts[0].results.tiktok.state, "skipped"); assert.match(db.posts[0].error, /TikTok: O TikTok só aceita vídeos/);

  // Instagram + TikTok: um falha, o outro sai
  db.posts.length = 0; db.posts.push(mkpost("t4", "Vídeo", ["instagram", "tiktok"]));
  ttStatus = "FAILED"; let ig = "IN_PROGRESS";
  setGraph((url, init) => url.pathname.endsWith("/IG1/media") ? gok({ id: "C4" }) : url.pathname.endsWith("/C4") ? gok({ status_code: ig }) : igOk("C4", "M4")(url));
  await tick(); ig = "FINISHED"; await tick();
  assert.equal(db.posts[0].status, "published"); assert.equal(db.posts[0].results.instagram.state, "done"); assert.equal(db.posts[0].results.tiktok.state, "failed");

  // token do TikTok expirado: renova e guarda cifrado
  ttStatus = "PUBLISH_COMPLETE";
  db.tiktok_accounts[0] = ttRow({ access_expires_at: new Date(Date.now() - 1000).toISOString() });
  globalThis.tiktokToken = async (init) => { const f = new URLSearchParams(init.body); assert.equal(f.get("grant_type"), "refresh_token"); assert.equal(f.get("refresh_token"), "TT-REFRESH"); return gok({ access_token: "TT-ACCESS", refresh_token: "TT-REFRESH2", expires_in: 86400, refresh_expires_in: 31536000 }); };
  db.posts.length = 0; db.posts.push(mkpost("t5", "Vídeo", ["tiktok"])); await tick(); await tick();
  assert.equal(db.posts[0].status, "published"); assert.equal(sec.decrypt(db.tiktok_accounts[0].refresh_enc), "TT-REFRESH2");
  assert.ok(Date.parse(db.tiktok_accounts[0].access_expires_at) > Date.now() + 80000000);

  // renovação recusada: pede nova ligação
  db.tiktok_accounts[0] = ttRow({ access_expires_at: new Date(Date.now() - 1000).toISOString() });
  globalThis.tiktokToken = async () => gok({ error: "invalid_grant", error_description: "Refresh token is invalid" }, 400);
  db.posts.length = 0; db.posts.push(mkpost("t6", "Vídeo", ["tiktok"])); await tick();
  assert.equal(db.posts[0].status, "failed"); assert.equal(db.tiktok_accounts[0].needs_reconnect, true);
  db.tiktok_accounts.length = 0;

  // posts futuros não saem
  db.posts.length = 0; db.posts.push(mkpost("p8", "Foto", ["instagram"], { publish_at: new Date(Date.now() + 3600000).toISOString() }));
  expectSummary(await tick(), {});
}
/* ---------- 9. enqueue com redes + ligações ---------- */
{
  // sem nenhuma rede utilizável
  const saved = db.social_accounts.splice(0);
  assert.equal((await mk("tokenA")).status, 409);
  db.social_accounts.push(...saved);
  // só Facebook ativo e TikTok ligado mas é foto
  db.profiles[0].networks = { instagram: false, facebook: true, tiktok: true };
  db.tiktok_accounts.push({ user_id: A, open_id: "O", display_name: "d", access_enc: sec.encrypt("x"), refresh_enc: sec.encrypt("y"), access_expires_at: new Date(Date.now() + 1e7).toISOString(), refresh_expires_at: new Date(Date.now() + 1e9).toISOString(), needs_reconnect: false });
  db.profiles[0].posts_used = 0; db.posts.length = 0;
  assert.deepEqual((await body(await mk("tokenA"))).networks, ["facebook"]);
  assert.deepEqual((await body(await mk("tokenA", { tipo: "Vídeo", url: finalA.replace(".jpg", ".mp4") }))).networks, ["facebook", "tiktok"]);
  db.tiktok_accounts[0].needs_reconnect = true;
  assert.deepEqual((await body(await mk("tokenA", { tipo: "Vídeo", url: finalA.replace(".jpg", ".mp4") }))).networks, ["facebook"]);
  db.tiktok_accounts.length = 0; db.profiles[0].networks = { instagram: true, facebook: true, tiktok: false };
  // perfil devolve as ligações
  const snap = await body(await profile(req("/api/profile", { token: "tokenA" })));
  assert.equal(snap.connections.instagram.username, "declac.pt"); assert.equal(snap.connections.facebook.pageName, "Declac");
}
/* ---------- 10. ligação à Meta e ao TikTok ---------- */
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
  setGraph((url) => {
    if (url.pathname.endsWith("/oauth/access_token")) return gok({ access_token: url.searchParams.get("grant_type") ? "LONG" : "SHORT" });
    if (url.pathname.endsWith("/me/accounts")) return gok({ data: [{ id: "PX", name: "Sem IG", access_token: "t0" }, { id: "P9", name: "Loja B", access_token: "PT9", instagram_business_account: { id: "IG9", username: "lojab" } }] });
    throw new Error("graph " + url.pathname);
  });
  assert.equal((await go(`code=abc&state=${sec.signState(B)}`)).headers.get("location"), "https://app.test/?meta=ok");
  const acc = db.social_accounts.find((x) => x.user_id === B);
  assert.equal(acc.ig_user_id, "IG9"); assert.notEqual(acc.token_enc, "PT9"); assert.equal(sec.decrypt(acc.token_enc), "PT9");
  // só uma página de Facebook, sem Instagram: liga na mesma
  setGraph((url) => url.pathname.endsWith("/me/accounts") ? gok({ data: [{ id: "PX", name: "Só FB", access_token: "tX" }] }) : gok({ access_token: "T" }));
  assert.equal((await go(`code=abc&state=${sec.signState(B)}`)).headers.get("location"), "https://app.test/?meta=ok");
  const only = db.social_accounts.find((x) => x.user_id === B);
  assert.equal(only.fb_page_id, "PX"); assert.equal(only.ig_user_id, null);
  // sem páginas
  setGraph((url) => url.pathname.endsWith("/me/accounts") ? gok({ data: [] }) : gok({ access_token: "T" }));
  assert.equal((await go(`code=abc&state=${sec.signState(B)}`)).headers.get("location"), "https://app.test/?meta=sem-pagina");
  const dis = await load("functions/meta-disconnect.mjs");
  assert.equal((await dis(req("/api/meta-disconnect", { method: "POST", token: "tokenB", body: {} }))).status, 200);
  assert.ok(!db.social_accounts.some((x) => x.user_id === B));

  // TikTok
  const tconnect = await load("functions/tiktok-connect.mjs");
  const td = await body(await tconnect(req("/api/tiktok-connect", { method: "POST", token: "tokenB", body: {} })));
  const tu = new URL(td.url); assert.equal(tu.host, "www.tiktok.com"); assert.equal(tu.searchParams.get("client_key"), "tk");
  assert.equal(tu.searchParams.get("scope"), "user.info.basic,video.publish"); assert.equal(sec.verifyState(tu.searchParams.get("state")), B);
  assert.equal(tu.searchParams.get("redirect_uri"), "https://app.test/api/tiktok-callback");
  const tcb = await load("functions/tiktok-callback.mjs");
  const tgo = (qs) => tcb(new Request(`https://app.test/api/tiktok-callback?${qs}`));
  assert.equal((await tgo("code=1&state=lixo")).headers.get("location"), "https://app.test/?tiktok=sessao");
  assert.equal((await tgo("error=access_denied")).headers.get("location"), "https://app.test/?tiktok=cancelado");
  let scope = "user.info.basic,video.publish";
  globalThis.tiktokToken = async (init) => { const f = new URLSearchParams(init.body); assert.equal(f.get("grant_type"), "authorization_code"); assert.equal(f.get("client_secret"), "tsec"); return gok({ access_token: "NEW-A", refresh_token: "NEW-R", expires_in: 86400, refresh_expires_in: 31536000, open_id: "OID9", scope }); };
  globalThis.tiktokHandler = async (url, init) => url.pathname === "/v2/oauth/token/" ? globalThis.tiktokToken(init) : gok({ data: { user: { open_id: "OID9", display_name: "Loja B" } }, error: { code: "ok" } });
  scope = "user.info.basic";
  assert.equal((await tgo(`code=c&state=${sec.signState(B)}`)).headers.get("location"), "https://app.test/?tiktok=sem-permissao");
  assert.equal(db.tiktok_accounts.length, 0);
  scope = "user.info.basic,video.publish";
  assert.equal((await tgo(`code=c&state=${sec.signState(B)}`)).headers.get("location"), "https://app.test/?tiktok=ok");
  const row = db.tiktok_accounts.find((x) => x.user_id === B);
  assert.equal(row.display_name, "Loja B"); assert.notEqual(row.access_enc, "NEW-A"); assert.equal(sec.decrypt(row.access_enc), "NEW-A"); assert.equal(sec.decrypt(row.refresh_enc), "NEW-R");
  const snapB = await body(await profile(req("/api/profile", { token: "tokenB" })));
  assert.equal(snapB.connections.tiktok.displayName, "Loja B"); assert.equal(snapB.connections.tiktok.connected, true);
  const tdis = await load("functions/tiktok-disconnect.mjs");
  assert.equal((await tdis(req("/api/tiktok-disconnect", { method: "POST", token: "tokenB", body: {} }))).status, 200);
  assert.equal(db.tiktok_accounts.length, 0);
}
/* ---------- 10b. Instagram com login unificado (sem Página do Facebook) ---------- */
{
  const ic = await load("functions/instagram-connect.mjs");
  const d = await body(await ic(req("/api/instagram-connect", { method: "POST", token: "tokenA", body: {} })));
  const u = new URL(d.url); assert.equal(u.host, "www.facebook.com"); assert.match(u.pathname, /\/dialog\/oauth$/);
  assert.equal(u.searchParams.get("config_id"), "cfg123"); assert.equal(u.searchParams.get("redirect_uri"), "https://app.test/api/instagram-callback");
  assert.equal(u.searchParams.get("response_type"), "code"); assert.equal(sec.verifyState(u.searchParams.get("state")), A);

  const icb = await load("functions/instagram-callback.mjs");
  const go = (qs) => icb(new Request(`https://app.test/api/instagram-callback?${qs}`));
  assert.equal((await go("code=1&state=lixo")).headers.get("location"), "https://app.test/?instagram=sessao");
  assert.equal((await go("error=access_denied")).headers.get("location"), "https://app.test/?instagram=cancelado");
  let assigned = [];
  setGraph(async (url) => {
    if (url.pathname.endsWith("/oauth/access_token")) { assert.equal(url.searchParams.get("code"), "abc"); return gok({ access_token: "SUAT" }); }
    if (url.pathname.endsWith("/me/assigned_instagram_accounts")) { assert.equal(url.searchParams.get("access_token"), "SUAT"); return gok({ data: assigned }); }
    throw new Error("meta inesperado " + url.href);
  });
  assert.equal((await go(`code=abc&state=${sec.signState(A)}`)).headers.get("location"), "https://app.test/?instagram=sem-permissao");
  assert.equal(db.instagram_accounts.length, 0);
  assigned = [{ id: "17841", username: "declac.pt" }];
  assert.equal((await go(`code=abc&state=${sec.signState(A)}`)).headers.get("location"), "https://app.test/?instagram=ok");
  const row = db.instagram_accounts.find((x) => x.user_id === A);
  assert.equal(row.username, "declac.pt"); assert.equal(row.ig_user_id, "17841"); assert.equal(sec.decrypt(row.token_enc), "SUAT"); assert.notEqual(row.token_enc, "SUAT");
  const snap = await body(await profile(req("/api/profile", { token: "tokenA" })));
  assert.equal(snap.connections.instagram.username, "declac.pt");

  // publica com o Instagram ligado (e não pela Página do Facebook)
  const igLog = [];
  setGraph(async (url, init) => {
    igLog.push(`${init?.method || "GET"} ${url.pathname}`);
    if (url.pathname.endsWith("/17841/media")) { assert.ok(String(init.body).includes("image_url")); assert.ok(String(init.body).includes("access_token=SUAT")); return gok({ id: "CD1" }); }
    if (url.pathname.endsWith("/CD1")) return gok({ status_code: "FINISHED" });
    if (url.pathname.endsWith("/17841/media_publish")) return gok({ id: "MD1" });
    throw new Error("meta inesperado " + url.href);
  });
  db.posts.length = 0; db.posts.push(mkpost("ig1", "Foto", ["instagram"]));
  expectSummary(await tick(), { started: 1, published: 1 });
  assert.equal(db.posts[0].results.instagram.id, "MD1"); assert.equal(igLog.length, 3);

  // token inválido: pede para voltar a ligar
  setGraph(async () => gok({ error: { message: "Invalid OAuth access token", code: 190 } }, 400));
  db.posts.length = 0; db.posts.push(mkpost("ig2", "Foto", ["instagram"]));
  expectSummary(await tick(), { started: 1, failed: 1 });
  assert.equal(db.instagram_accounts[0].needs_reconnect, true);
  const idis = await load("functions/instagram-disconnect.mjs");
  assert.equal((await idis(req("/api/instagram-disconnect", { method: "POST", token: "tokenA", body: {} }))).status, 200);
  assert.equal(db.instagram_accounts.length, 0);
}

/* ---------- montagem: validação dos excertos da IA ---------- */
{
  const { cleanSegments } = await import("../netlify/functions/compose.mjs");
  const vids = [{ publicId: "no-ar/u/a", duration: 10 }, { publicId: "no-ar/u/b", duration: 6 }];
  const segs = cleanSegments([
    { video: 1, inicio: 2, duracao: 4 },
    { video: 2, inicio: 5.8, duracao: 3 },   // quase no fim: descartado
    { video: 3, inicio: 0, duracao: 3 },     // vídeo inexistente
    { video: 2, inicio: 1, duracao: 20 },    // limita a 8 s e ao que resta do vídeo
    { video: 1, inicio: 0, duracao: 0.2 },   // curto demais
  ], vids, 30);
  assert.deepEqual(segs, [{ publicId: "no-ar/u/a", start: 2, dur: 4 }, { publicId: "no-ar/u/b", start: 1, dur: 5 }]);
  assert.deepEqual(cleanSegments([{ video: 1, inicio: 0, duracao: 5 }, { video: 2, inicio: 0, duracao: 5 }], vids, 8).map((s) => s.dur), [5, 4], "corta o último para caber no total");
  assert.deepEqual(cleanSegments("x", vids, 30), []);
  // O vídeo 1 sozinho enche o total: o vídeo 2 tem de entrar na mesma.
  const big = [{ publicId: "no-ar/u/a", duration: 40 }, { publicId: "no-ar/u/b", duration: 40 }];
  const mix = cleanSegments([
    { video: 1, inicio: 0, duracao: 8 }, { video: 1, inicio: 10, duracao: 8 }, { video: 1, inicio: 20, duracao: 8 },
    { video: 1, inicio: 30, duracao: 8 }, { video: 2, inicio: 0, duracao: 8 },
  ], big, 30);
  assert.ok(mix.some((x) => x.publicId === "no-ar/u/b"), "o vídeo 2 aparece na montagem");
  assert.ok(mix.reduce((n, x) => n + x.dur, 0) <= 31);
}

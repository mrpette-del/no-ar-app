import { requireUser, readJson, json, fail, cleanText, normalizeHashtags } from "../lib/shared.mjs";
import { loadProfile, planInfo } from "../lib/account.mjs";
import { select, insert, rpc } from "../lib/db.mjs";
import { nextSlot } from "../lib/slots.mjs";

const TIPOS = ["Foto", "Vídeo", "Carrossel"];
const MIN_LEAD_MS = 10 * 60 * 1000;

// Põe um post aprovado na fila: a app atribui-lhe o próximo horário livre e o publicador
// (função agendada) publica-o no Instagram e no Facebook nessa altura.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const body = await readJson(req);
  if (!body) return fail("Pedido inválido.");

  const tipo = String(body.tipo || "");
  if (!TIPOS.includes(tipo)) return fail('O tipo tem de ser "Foto", "Vídeo" ou "Carrossel".');

  // Só se publica o que está na pasta Cloudinary do próprio utilizador.
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
  const expectedExt = tipo === "Vídeo" ? ".mp4" : ".jpg";
  const okUrl = (u) => typeof u === "string" && Boolean(cloud) && u.startsWith(`https://res.cloudinary.com/${cloud}/`) && u.includes(`/no-ar/${user.id}/`) && u.endsWith(expectedExt);
  let urls = null;
  let url = String(body.url || "");
  if (tipo === "Carrossel") {
    urls = Array.isArray(body.urls) ? body.urls.map(String) : [];
    if (urls.length < 2 || urls.length > 10) return fail("Um carrossel precisa de 2 a 10 fotos.");
    if (!urls.every(okUrl)) return fail("As fotos têm de ser da tua pasta do Cloudinary e terminar em .jpg.");
    url = urls[0];
  } else if (!okUrl(url)) {
    return fail(`O endereço tem de ser da tua pasta do Cloudinary e terminar em ${expectedExt}.`);
  }

  const legenda = cleanText(body.legenda, 1800);
  if (!legenda) return fail("A legenda está vazia.");
  const hashtags = normalizeHashtags(body.hashtags, 30);
  if (legenda.length + hashtags.length + 2 > 2200) return fail("Legenda e hashtags passam o limite de 2200 caracteres.");

  const profile = await loadProfile(user.id);
  if (!profile) return fail("Perfil não encontrado.", 404);
  const plan = planInfo(profile);
  if (plan.id === "expired") return fail("A tua subscrição expirou. Renova para continuar.", 402);

  // Redes escolhidas pelo cliente que estão realmente ligadas (o TikTok só aceita vídeos).
  const [meta] = await select("social_accounts", `user_id=eq.${user.id}`);
  const [tiktok] = await select("tiktok_accounts", `user_id=eq.${user.id}`);
  const [igDirect] = await select("instagram_accounts", `user_id=eq.${user.id}`);
  const wanted = { instagram: true, facebook: true, tiktok: false, ...(profile.networks || {}) };
  const available = {
    instagram: igDirect
      ? !igDirect.needs_reconnect
      : Boolean(meta?.ig_user_id) && !meta?.needs_reconnect,
    facebook: Boolean(meta?.fb_page_id) && !meta?.needs_reconnect,
    tiktok: Boolean(tiktok) && !tiktok.needs_reconnect && tipo === "Vídeo",
  };
  const networks = Object.keys(available).filter((n) => wanted[n] && available[n]);
  if (!networks.length) {
    const expired = Boolean(meta?.needs_reconnect || igDirect?.needs_reconnect || tiktok?.needs_reconnect);
    return fail(expired
      ? "A ligação a uma das tuas redes expirou. Volta a ligá-la nas Definições."
      : "Liga pelo menos uma rede (e deixa-a ativa) nas Definições antes de pôr posts na fila.", 409);
  }

  const pending = await select("posts", `user_id=eq.${user.id}&status=in.(queued,processing)&order=publish_at.desc&limit=1&select=publish_at`);
  const lastMs = pending.length ? Date.parse(pending[0].publish_at) : 0;
  const after = Math.max(Date.now() + MIN_LEAD_MS, lastMs);
  // O cliente pode escolher o dia e a hora; sem escolha, usa o próximo horário livre.
  const chosen = body.publishAt ? Date.parse(String(body.publishAt)) : NaN;
  if (body.publishAt && !Number.isFinite(chosen)) return fail("A data escolhida não é válida.");
  if (Number.isFinite(chosen) && (chosen < Date.now() + MIN_LEAD_MS - 60000 || chosen > Date.now() + 366 * 86400000)) {
    return fail("Escolhe uma data a partir de daqui a 10 minutos e até um ano.");
  }
  let publishAt;
  try {
    const tpl = (profile.business?.templates || []).find((t) => t.id === body.templateId);
    const days = tpl?.publishDays || profile.publish_days;
    const hour = Number.isInteger(tpl?.publishHour) ? tpl.publishHour : profile.publish_hour;
    const minute = Number.isInteger(tpl?.publishMinute) ? tpl.publishMinute : (Number.isInteger(profile.business?.publishMinute) ? profile.business.publishMinute : 0);
    publishAt = Number.isFinite(chosen) ? chosen : nextSlot(after, days, hour, profile.timezone, minute);
  } catch (err) {
    return fail(err.message);
  }

  const allowed = await rpc("consume_quota", { p_user: user.id, p_kind: "post", p_limit: plan.limits.posts });
  if (!allowed) return fail("Chegaste ao limite de posts do teu plano.", 402);

  try {
    const [row] = await insert("posts", {
      user_id: user.id, tipo, nicho: cleanText(body.nicho, 60), url, ...(urls ? { urls } : {}), legenda, hashtags,
      publish_at: new Date(publishAt).toISOString(), networks,
    });
    return json({ ok: true, id: row.id, publishAt: row.publish_at, networks });
  } catch {
    await rpc("refund_post", { p_user: user.id }).catch(() => {});
    return fail("Não foi possível guardar o post.", 500);
  }
};

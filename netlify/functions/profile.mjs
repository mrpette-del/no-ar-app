import { requireUser, readJson, json, fail, cleanText, clamp } from "../lib/shared.mjs";
import { loadProfile, planInfo, publicProfile } from "../lib/account.mjs";
import { select, update } from "../lib/db.mjs";

const CAPTION_LANGS = ["pt", "en", "fr", "es", "it", "ru", "zh", "ja"];

function cleanBusiness(b = {}) {
  return {
    idioma: CAPTION_LANGS.includes(b.idioma) ? b.idioma : "pt",
    nome: cleanText(b.nome, 120),
    descricao: cleanText(b.descricao, 600),
    tom: cleanText(b.tom, 120),
    nichos: (Array.isArray(b.nichos) ? b.nichos : []).map((n) => cleanText(n, 60)).filter(Boolean).slice(0, 12),
    cta: cleanText(b.cta, 200),
    pontosChave: cleanText(b.pontosChave, 600),
    estrutura: cleanText(b.estrutura, 900),
    hashtagsBase: cleanText(b.hashtagsBase, 300),
    maxFrases: clamp(b.maxFrases, 1, 8, 4),
  };
}

function cleanTemplates(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 20).map((t, i) => {
    let id = cleanText(t?.id, 40) || `t${i + 1}`;
    while (seen.has(id)) id += "x";
    seen.add(id);
    const days = [...new Set((Array.isArray(t?.publishDays) ? t.publishDays : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6).sort();
    return {
      id, name: cleanText(t?.name, 60) || `Template ${i + 1}`, ...cleanBusiness(t),
      publishDays: days.length ? days : [2, 4, 6],
      publishHour: clamp(t?.publishHour, 0, 23, 11),
      publishMinute: clamp(t?.publishMinute, 0, 59, 0),
      autoApprove: Boolean(t?.autoApprove),
    };
  });
}

async function snapshot(user) {
  const profile = await loadProfile(user.id);
  if (!profile) return null;
  const [meta] = await select("social_accounts", `user_id=eq.${user.id}&select=page_name,ig_user_id,ig_username,needs_reconnect`);
  const [igd] = await select("instagram_accounts", `user_id=eq.${user.id}&select=username,needs_reconnect`);
  const [tt] = await select("tiktok_accounts", `user_id=eq.${user.id}&select=display_name,needs_reconnect`);
  return {
    email: user.email,
    profile: publicProfile(profile),
    plan: planInfo(profile),
    connections: {
      facebook: meta ? { connected: true, pageName: meta.page_name, needsReconnect: meta.needs_reconnect } : { connected: false },
      instagram: igd
        ? { connected: true, username: igd.username, needsReconnect: igd.needs_reconnect }
        : meta?.ig_user_id ? { connected: true, username: meta.ig_username, needsReconnect: meta.needs_reconnect } : { connected: false },
      tiktok: tt ? { connected: true, displayName: tt.display_name, needsReconnect: tt.needs_reconnect } : { connected: false },
    },
  };
}

export default async (req) => {
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  if (req.method === "GET") {
    const data = await snapshot(user);
    return data ? json(data) : fail("Perfil não encontrado.", 404);
  }

  if (req.method === "PUT") {
    const body = await readJson(req);
    if (!body) return fail("Pedido inválido.");
    const fields = {};
    if (Array.isArray(body.templates)) {
      const templates = cleanTemplates(body.templates);
      if (!templates.length) return fail("Tem de existir pelo menos um template.");
      const active = templates.find((t) => t.id === body.activeTemplate) || templates[0];
      // O template ativo é copiado para os campos que a IA e a fila já lêem.
      fields.business = { ...cleanBusiness(active), publishMinute: active.publishMinute, templates, activeTemplate: active.id };
      fields.publish_days = active.publishDays;
      fields.publish_hour = active.publishHour;
      fields.auto_approve = active.autoApprove;
    } else if (body.business) {
      const prev = (await loadProfile(user.id))?.business || {};
      fields.business = { ...cleanBusiness(body.business), templates: prev.templates, activeTemplate: prev.activeTemplate, publishMinute: body.publishMinute !== undefined ? clamp(body.publishMinute, 0, 59, 0) : prev.publishMinute };
      if (!fields.business.templates) { delete fields.business.templates; delete fields.business.activeTemplate; }
      if (fields.business.publishMinute === undefined) delete fields.business.publishMinute;
    }
    if (body.publishDays) {
      const days = [...new Set((Array.isArray(body.publishDays) ? body.publishDays : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      if (!days.length) return fail("Escolhe pelo menos um dia de publicação.");
      fields.publish_days = days.sort();
    }
    if (body.publishMinute !== undefined && !fields.business) {
      const prev = (await loadProfile(user.id))?.business || {};
      fields.business = { ...prev, publishMinute: clamp(body.publishMinute, 0, 59, 0) };
    }
    if (body.publishHour !== undefined) fields.publish_hour = clamp(body.publishHour, 0, 23, 11);
    if (body.autoApprove !== undefined) fields.auto_approve = Boolean(body.autoApprove);
    if (body.networks && typeof body.networks === "object") {
      fields.networks = {
        instagram: Boolean(body.networks.instagram), facebook: Boolean(body.networks.facebook), tiktok: Boolean(body.networks.tiktok),
      };
    }
    if (!Object.keys(fields).length) return fail("Nada para guardar.");
    await update("profiles", `user_id=eq.${user.id}`, fields);
    return json(await snapshot(user));
  }

  return fail("Método não permitido.", 405);
};

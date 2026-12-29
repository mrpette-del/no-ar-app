import { requireUser, readJson, json, fail, cleanText, normalizeHashtags } from "../lib/shared.mjs";
import { select, update, rpc } from "../lib/db.mjs";

const FIELDS = "id,tipo,nicho,url,urls,legenda,hashtags,publish_at,status,error,published_at,networks,results";

// GET: lista os posts do utilizador. POST {id}: cancela um post que ainda não saiu.
export default async (req) => {
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  if (req.method === "GET") {
    const posts = await select("posts", `user_id=eq.${user.id}&order=publish_at.desc&limit=60&select=${FIELDS}`);
    return json({ posts });
  }

  if (req.method === "POST") {
    const body = await readJson(req);
    const id = String(body?.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Pedido inválido.");
    if (body.edit) {
      const e = body.edit;
      const fields = {};
      if (e.legenda !== undefined) {
        const legenda = cleanText(e.legenda, 1800);
        if (!legenda) return fail("A legenda está vazia.");
        fields.legenda = legenda;
      }
      if (e.hashtags !== undefined) fields.hashtags = normalizeHashtags(e.hashtags, 30);
      if (fields.legenda !== undefined || fields.hashtags !== undefined) {
        if ((fields.legenda || "").length + (fields.hashtags || "").length + 2 > 2200) return fail("Legenda e hashtags passam o limite de 2200 caracteres.");
      }
      if (e.publishAt) {
        const t = Date.parse(String(e.publishAt));
        if (!Number.isFinite(t) || t < Date.now() + 5 * 60000 || t > Date.now() + 366 * 86400000) return fail("Escolhe uma data a partir de daqui a 5 minutos e até um ano.");
        fields.publish_at = new Date(t).toISOString();
      }
      if (!Object.keys(fields).length) return fail("Nada para alterar.");
      const done = await update("posts", `id=eq.${id}&user_id=eq.${user.id}&status=eq.queued`, fields);
      if (!done.length) return fail("Este post já não pode ser editado.", 409);
      return json({ ok: true });
    }
    const cancelled = await update("posts", `id=eq.${id}&user_id=eq.${user.id}&status=eq.queued`, { status: "cancelled" });
    if (!cancelled.length) return fail("Este post já não pode ser cancelado.", 409);
    await rpc("refund_post", { p_user: user.id }).catch(() => {});
    return json({ ok: true });
  }

  return fail("Método não permitido.", 405);
};

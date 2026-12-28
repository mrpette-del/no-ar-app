import { requireUser, readJson, json, fail } from "../lib/shared.mjs";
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
    const cancelled = await update("posts", `id=eq.${id}&user_id=eq.${user.id}&status=eq.queued`, { status: "cancelled" });
    if (!cancelled.length) return fail("Este post já não pode ser cancelado.", 409);
    await rpc("refund_post", { p_user: user.id }).catch(() => {});
    return json({ ok: true });
  }

  return fail("Método não permitido.", 405);
};

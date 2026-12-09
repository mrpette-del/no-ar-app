import { requireUser, json, fail } from "../lib/shared.mjs";
import { remove, update } from "../lib/db.mjs";

export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;
  await remove("instagram_accounts", `user_id=eq.${user.id}`);
  // Se o Instagram também veio pela ligação antiga do Facebook, limpa-o sem mexer na Página.
  await update("social_accounts", `user_id=eq.${user.id}`, { ig_user_id: null, ig_username: "" }).catch(() => {});
  return json({ ok: true });
};

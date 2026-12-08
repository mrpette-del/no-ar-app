import { requireUser, json, fail } from "../lib/shared.mjs";
import { remove } from "../lib/db.mjs";

export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;
  await remove("social_accounts", `user_id=eq.${user.id}`);
  return json({ ok: true });
};

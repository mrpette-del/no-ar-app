import { requireUser, readJson, json, fail } from "../lib/shared.mjs";

// Apaga a conta e todos os dados do utilizador (obrigatório nas lojas de apps).
// As tabelas têm "on delete cascade", por isso apagar o utilizador do Supabase apaga o resto.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;
  const body = await readJson(req);
  if (body?.confirm !== "APAGAR") return fail('Escreve "APAGAR" para confirmar.');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
    method: "DELETE", headers: { apikey: key, authorization: `Bearer ${key}` },
  });
  if (!res.ok) return fail("Não foi possível apagar a conta.", 502);
  return json({ ok: true });
};

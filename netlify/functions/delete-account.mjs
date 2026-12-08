import { requireUser, readJson, json, fail } from "../lib/shared.mjs";

// Apaga os ficheiros do utilizador no Cloudinary (melhor esforço): imagens e vídeos da pasta no-ar/<id>.
async function deleteCloudinaryFolder(userId) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) return;
  const auth = "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
  for (const type of ["image", "video"]) {
    try {
      // O Cloudinary apaga até 1000 ficheiros por pedido; repete até acabar (máx. 20 voltas).
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/${type}/upload?prefix=${encodeURIComponent(`no-ar/${userId}/`)}&all=true`, {
          method: "DELETE", headers: { authorization: auth },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.partial) break;
      }
    } catch {
      /* se falhar, a conta apaga-se na mesma; os ficheiros ficam a pedido para limpeza manual */
    }
  }
}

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
  await deleteCloudinaryFolder(user.id);
  return json({ ok: true });
};

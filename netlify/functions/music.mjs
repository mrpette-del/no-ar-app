import { requireUser, readJson, json, fail } from "../lib/shared.mjs";

// Biblioteca de músicas e música criada por IA (action: "generate"). Fica ligada à Mubert (música livre de direitos, para apps);
// enquanto não houver chave configurada, a app mostra o aviso "em breve".
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { denied } = await requireUser(req);
  if (denied) return denied;
  const body = await readJson(req);
  if (!body) return fail("Pedido inválido.");
  if (!process.env.MUBERT_API_KEY) return json({ configured: false, tracks: [] });
  return json({ configured: true, tracks: [] });
};

import { createHash } from "node:crypto";
import { requireUser, json, fail } from "../lib/shared.mjs";
import { loadProfile, planInfo } from "../lib/account.mjs";

// Assina um upload direto do browser para o Cloudinary, para o API secret nunca sair do servidor.
// Cada utilizador só pode enviar para a sua própria pasta: no-ar/<id do utilizador>.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    return fail("O servidor não tem as variáveis do Cloudinary configuradas.", 500);
  }

  const plan = planInfo(await loadProfile(user.id));
  if (plan.id === "expired") return fail("A tua subscrição expirou. Renova para continuar.", 402);
  // Cada ficheiro enviado gasta uma análise de IA, por isso quem já esgotou as análises não pode
  // continuar a encher o armazenamento.
  if (plan.used.ai >= plan.limits.ai) return fail("Chegaste ao limite de análises do teu plano.", 402);

  const folder = `no-ar/${user.id}`;
  const timestamp = Math.floor(Date.now() / 1000);
  // Os parâmetros assinados entram por ordem alfabética, seguidos do API secret.
  const signature = createHash("sha1").update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest("hex");

  return json({ cloudName, apiKey, timestamp, folder, signature });
};

import { createHash } from "node:crypto";
import { requireUser, readJson, json, fail } from "../lib/shared.mjs";

// Biblioteca de músicas livres de direitos (Openverse: só CC0 e domínio público, que podem ser usadas
// em publicações comerciais sem atribuição). A música escolhida é copiada para a pasta do utilizador
// no Cloudinary, para poder entrar no vídeo.
const STYLE_QUERY = {
  Inspiradora: "inspiring", Motivacional: "motivational", Cinematográfica: "cinematic", Energética: "energetic",
  Calma: "calm", Alegre: "happy", Elegante: "elegant", Épica: "epic", "Hip-hop": "hip hop",
  Eletrónica: "electronic", Acústica: "acoustic", Rock: "rock",
};

async function searchTracks(style, q) {
  const terms = [STYLE_QUERY[style] || "", String(q || "").trim().slice(0, 60)].filter(Boolean).join(" ") || "background";
  const url = `https://api.openverse.org/v1/audio/?${new URLSearchParams({
    q: terms, category: "music", license: "cc0,pdm", page_size: "20", mature: "false",
  })}`;
  const r = await fetch(url, { headers: { "User-Agent": "NUAR/1.0" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`A biblioteca não respondeu (${r.status}). Tenta daqui a um instante.`);
  const data = await r.json();
  return (data.results || [])
    .filter((t) => typeof t.url === "string" && t.url.startsWith("http"))
    .map((t) => ({
      id: String(t.id),
      title: String(t.title || "Sem título").slice(0, 80),
      style: style || (Array.isArray(t.genres) ? t.genres[0] || "" : ""),
      creator: String(t.creator || "").slice(0, 60),
      previewUrl: t.url.replace(/^http:/, "https:"),
      sourceUrl: t.url.replace(/^http:/, "https:"),
    }));
}

async function importTrack(user, src) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return fail("O servidor não tem as variáveis do Cloudinary configuradas.", 500);
  if (!/^https:\/\/[^\s]+$/.test(src)) return fail("Endereço da música inválido.");
  const folder = `no-ar/${user.id}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHash("sha1").update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest("hex");
  const form = new FormData();
  form.append("file", src);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("signature", signature);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(50000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.public_id) return fail(`Não foi possível importar esta música (${data?.error?.message || r.status}). Tenta outra.`, 502);
  return json({ publicId: data.public_id, cloudName });
}

export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;
  const body = await readJson(req);
  if (!body) return fail("Pedido inválido.");
  if (body.action === "generate") return json({ configured: false, tracks: [] });
  if (body.action === "import") return importTrack(user, String(body.url || ""));
  try {
    return json({ configured: true, tracks: await searchTracks(String(body.style || ""), body.q) });
  } catch (e) {
    return fail(e.message || "Não foi possível pesquisar a biblioteca.", 502);
  }
};

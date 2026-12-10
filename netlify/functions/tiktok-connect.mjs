import { requireUser, json, fail } from "../lib/shared.mjs";
import { signState } from "../lib/secrets.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");

// Devolve o endereço de login do TikTok onde o utilizador autoriza a app a publicar vídeos.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;
  const key = process.env.TIKTOK_CLIENT_KEY;
  if (!key || !appUrl()) return fail("O servidor não tem a app do TikTok configurada.", 500);
  const params = new URLSearchParams({
    client_key: key,
    scope: "user.info.basic,video.publish",
    response_type: "code",
    redirect_uri: `${appUrl()}/api/tiktok-callback`,
    state: signState(user.id),
  });
  return json({ url: `https://www.tiktok.com/v2/auth/authorize/?${params}` });
};

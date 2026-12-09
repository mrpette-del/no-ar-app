import { requireUser, json, fail } from "../lib/shared.mjs";
import { signState } from "../lib/secrets.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || "").replace(/\/$/, "");

// Devolve o endereço de login do Instagram onde o utilizador autoriza a app a publicar.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const appId = process.env.INSTAGRAM_APP_ID;
  if (!appId || !appUrl()) return fail("O servidor não tem a app do Instagram configurada.", 500);

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: `${appUrl()}/api/instagram-callback`,
    response_type: "code",
    scope: "instagram_business_basic,instagram_business_content_publish",
    state: signState(user.id),
  });
  return json({ url: `https://www.instagram.com/oauth/authorize?${params}` });
};

import { requireUser, json, fail } from "../lib/shared.mjs";
import { signState } from "../lib/secrets.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");

// Devolve o endereço de login (login unificado da Meta) onde o cliente entra com o Instagram.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const appId = process.env.META_APP_ID;
  const configId = process.env.INSTAGRAM_CONFIG_ID;
  if (!appId || !configId || !appUrl()) return fail("O servidor não tem o login do Instagram configurado.", 500);

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: `${appUrl()}/api/instagram-callback`,
    response_type: "code",
    config_id: configId,
    state: signState(user.id),
  });
  return json({ url: `https://www.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}/dialog/oauth?${params}` });
};

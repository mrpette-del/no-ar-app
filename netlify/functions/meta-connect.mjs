import { requireUser, json, fail } from "../lib/shared.mjs";
import { signState } from "../lib/secrets.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");

// Devolve o endereço de login da Meta onde o utilizador autoriza a app a publicar na sua página.
export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const appId = process.env.META_APP_ID;
  if (!appId || !appUrl()) return fail("O servidor não tem a app da Meta configurada.", 500);

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: `${appUrl()}/api/meta-callback`,
    state: signState(user.id),
    response_type: "code",
  });
  if (process.env.META_LOGIN_CONFIG_ID) {
    params.set("config_id", process.env.META_LOGIN_CONFIG_ID);
  } else {
    params.set("scope", "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish");
  }
  const version = process.env.META_GRAPH_VERSION || "v23.0";
  return json({ url: `https://www.facebook.com/${version}/dialog/oauth?${params}` });
};

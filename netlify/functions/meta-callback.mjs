import { graph } from "../lib/meta.mjs";
import { verifyState, encrypt } from "../lib/secrets.mjs";
import { upsert } from "../lib/db.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");
const back = (motivo) => Response.redirect(`${appUrl()}/?meta=${motivo}`, 302);

// A Meta devolve o utilizador para aqui com ?code=...&state=...
export default async (req) => {
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back("cancelado");
  const userId = verifyState(q.get("state"));
  if (!userId) return back("sessao");
  const code = q.get("code");
  if (!code) return back("erro");

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) return back("erro");

  try {
    const short = await graph("oauth/access_token", {
      params: { client_id: appId, client_secret: appSecret, redirect_uri: `${appUrl()}/api/meta-callback`, code },
    });
    const long = await graph("oauth/access_token", {
      params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: short.access_token },
    });
    const pages = await graph("me/accounts", {
      params: { fields: "id,name,access_token,instagram_business_account{id,username}", limit: 100, access_token: long.access_token },
    });
    // Prefere a página que tem Instagram ligado; aceita também uma página só de Facebook.
    let usable = (pages.data || []).filter((p) => p.access_token);

    // Páginas geridas através de um portfólio de negócio não aparecem em me/accounts.
    // Neste caso vão-se buscar as páginas escolhidas no ecrã de permissões (granular_scopes).
    if (!usable.length) {
      try {
        const dbg = await graph("debug_token", {
          params: { input_token: long.access_token, access_token: `${appId}|${appSecret}` },
        });
        const ids = new Set();
        for (const g of dbg?.data?.granular_scopes || []) {
          if (["pages_show_list", "pages_manage_posts", "pages_read_engagement"].includes(g.scope)) {
            for (const id of g.target_ids || []) ids.add(String(id));
          }
        }
        const found = [];
        for (const id of [...ids].slice(0, 20)) {
          try {
            const p = await graph(id, {
              params: { fields: "id,name,access_token,instagram_business_account{id,username}", access_token: long.access_token },
            });
            if (p?.access_token) found.push(p);
          } catch { /* sem acesso a esta página: tenta a seguinte */ }
        }
        usable = found;
      } catch { /* sem detalhe do token */ }
    }
    const page = usable.find((p) => p.instagram_business_account?.id) || usable[0];
    if (!page) return back("sem-pagina");

    await upsert("social_accounts", {
      user_id: userId,
      fb_page_id: page.id,
      page_name: page.name || "",
      ig_user_id: page.instagram_business_account?.id || null,
      ig_username: page.instagram_business_account?.username || "",
      token_enc: encrypt(page.access_token),
      needs_reconnect: false,
      connected_at: new Date().toISOString(),
    }, "user_id");
    return back("ok");
  } catch {
    return back("erro");
  }
};

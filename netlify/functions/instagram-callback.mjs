import { exchangeCode, longLived, profile } from "../lib/instagram.mjs";
import { verifyState, encrypt } from "../lib/secrets.mjs";
import { upsert } from "../lib/db.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || "").replace(/\/$/, "");
const back = (motivo) => Response.redirect(`${appUrl()}/?instagram=${motivo}`, 302);

// O Instagram devolve o utilizador para aqui com ?code=...&state=...
export default async (req) => {
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back("cancelado");
  const userId = verifyState(q.get("state"));
  if (!userId) return back("sessao");
  const code = (q.get("code") || "").replace(/#_$/, "");
  if (!code || !process.env.INSTAGRAM_APP_ID || !process.env.INSTAGRAM_APP_SECRET) return back("erro");

  try {
    const now = Date.now();
    const short = await exchangeCode(code, `${appUrl()}/api/instagram-callback`);
    const perms = Array.isArray(short.permissions) ? short.permissions : String(short.permissions || "").split(",");
    if (short.permissions && !perms.includes("instagram_business_content_publish")) return back("sem-permissao");
    const long = await longLived(short.access_token);
    const me = await profile(long.access_token);
    await upsert("instagram_accounts", {
      user_id: userId,
      ig_user_id: String(me.user_id || short.user_id),
      username: me.username || "",
      token_enc: encrypt(long.access_token),
      expires_at: new Date(now + (long.expires_in || 5184000) * 1000).toISOString(),
      needs_reconnect: false,
      connected_at: new Date(now).toISOString(),
    }, "user_id");
    return back("ok");
  } catch {
    return back("erro");
  }
};

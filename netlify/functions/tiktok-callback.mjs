import { exchangeCode, userInfo } from "../lib/tiktok.mjs";
import { verifyState, encrypt } from "../lib/secrets.mjs";
import { upsert } from "../lib/db.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");
const back = (motivo) => Response.redirect(`${appUrl()}/?tiktok=${motivo}`, 302);

// O TikTok devolve o utilizador para aqui com ?code=...&state=...
export default async (req) => {
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back("cancelado");
  const userId = verifyState(q.get("state"));
  if (!userId) return back("sessao");
  const code = q.get("code");
  if (!code || !process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) return back("erro");

  try {
    const now = Date.now();
    const tokens = await exchangeCode(code, `${appUrl()}/api/tiktok-callback`);
    if (!String(tokens.scope || "").includes("video.publish")) return back("sem-permissao");
    let name = "";
    try { name = (await userInfo(tokens.access_token)).display_name || ""; } catch { /* o nome é só para mostrar */ }
    await upsert("tiktok_accounts", {
      user_id: userId,
      open_id: tokens.open_id,
      display_name: name,
      access_enc: encrypt(tokens.access_token),
      refresh_enc: encrypt(tokens.refresh_token),
      access_expires_at: new Date(now + tokens.expires_in * 1000).toISOString(),
      refresh_expires_at: new Date(now + (tokens.refresh_expires_in || 0) * 1000).toISOString(),
      needs_reconnect: false,
      connected_at: new Date(now).toISOString(),
    }, "user_id");
    return back("ok");
  } catch {
    return back("erro");
  }
};

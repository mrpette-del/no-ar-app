import { exchangeCode, accounts } from "../lib/instagram.mjs";
import { verifyState, encrypt } from "../lib/secrets.mjs";
import { upsert } from "../lib/db.mjs";

const appUrl = () => (process.env.APP_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");
const back = (motivo) => Response.redirect(`${appUrl()}/?instagram=${motivo}`, 302);

// A Meta devolve o utilizador para aqui com ?code=...&state=...
export default async (req) => {
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back("cancelado");
  const userId = verifyState(q.get("state"));
  if (!userId) return back("sessao");
  const code = q.get("code");
  if (!code || !process.env.META_APP_ID || !process.env.META_APP_SECRET) return back("erro");

  try {
    const tok = await exchangeCode(code, `${appUrl()}/api/instagram-callback`);
    const list = await accounts(tok.access_token);
    if (!list.length) return back("sem-permissao");
    const acc = list[0];
    await upsert("instagram_accounts", {
      user_id: userId,
      ig_user_id: String(acc.id),
      username: acc.username || "",
      token_enc: encrypt(tok.access_token),
      expires_at: tok.expires_in ? new Date(Date.now() + tok.expires_in * 1000).toISOString() : null,
      needs_reconnect: false,
      connected_at: new Date().toISOString(),
    }, "user_id");
    return back("ok");
  } catch {
    return back("erro");
  }
};

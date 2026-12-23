// Um único ponto de entrada para toda a API. O plano gratuito do Vercel só
// aceita 12 funções por deploy; assim a app conta como 1.
import analyze from "../netlify/functions/analyze.mjs";
import compose from "../netlify/functions/compose.mjs";
import music from "../netlify/functions/music.mjs";
import deleteAccount from "../netlify/functions/delete-account.mjs";
import enqueue from "../netlify/functions/enqueue.mjs";
import instagramCallback from "../netlify/functions/instagram-callback.mjs";
import instagramConnect from "../netlify/functions/instagram-connect.mjs";
import instagramDisconnect from "../netlify/functions/instagram-disconnect.mjs";
import metaCallback from "../netlify/functions/meta-callback.mjs";
import metaConnect from "../netlify/functions/meta-connect.mjs";
import metaDisconnect from "../netlify/functions/meta-disconnect.mjs";
import profile from "../netlify/functions/profile.mjs";
import queue from "../netlify/functions/queue.mjs";
import signUpload from "../netlify/functions/sign-upload.mjs";
import tiktokCallback from "../netlify/functions/tiktok-callback.mjs";
import tiktokConnect from "../netlify/functions/tiktok-connect.mjs";
import tiktokDisconnect from "../netlify/functions/tiktok-disconnect.mjs";
import { runDue } from "../netlify/lib/publisher.mjs";

export const config = { maxDuration: 60 };

// Chamada de 5 em 5 minutos pelo GitHub Actions (.github/workflows/publicar.yml).
// Só aceita o pedido com o segredo CRON_SECRET, para ninguém de fora a disparar.
async function publishScheduled(request) {
  const auth = request.headers.get("authorization");
  const secrets = [process.env.CRON_SECRET, process.env.CRON_SECRET_2].filter(Boolean);
  if (!secrets.some((s) => auth === `Bearer ${s}`)) {
    return new Response("Não autorizado.", { status: 401 });
  }
  try {
    const summary = await runDue();
    console.log("publicador", JSON.stringify(summary));
    return Response.json({ ok: true, summary });
  } catch (err) {
    console.error("publicador falhou:", err.message);
    return Response.json({ ok: false, error: err.message }, { status: 500 });
  }
}

const ROUTES = {
  analyze,
  compose,
  "delete-account": deleteAccount,
  enqueue,
  "instagram-callback": instagramCallback,
  "instagram-connect": instagramConnect,
  "instagram-disconnect": instagramDisconnect,
  music,
  "meta-callback": metaCallback,
  "meta-connect": metaConnect,
  "meta-disconnect": metaDisconnect,
  profile,
  queue,
  "publish-scheduled": publishScheduled,
  "sign-upload": signUpload,
  "tiktok-callback": tiktokCallback,
  "tiktok-connect": tiktokConnect,
  "tiktok-disconnect": tiktokDisconnect,
};

export default {
  async fetch(request) {
    const name = new URL(request.url).pathname
      .replace(/^\/api\//, "")
      .replace(/\/+$/, "");
    const handler = Object.prototype.hasOwnProperty.call(ROUTES, name) ? ROUTES[name] : null;
    if (!handler) return new Response("Não encontrado.", { status: 404 });
    return handler(request);
  },
};

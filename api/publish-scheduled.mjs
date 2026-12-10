import { runDue } from "../netlify/lib/publisher.mjs";

export const config = { maxDuration: 60 };

// Chamada de 5 em 5 minutos pelo GitHub Actions (.github/workflows/publicar.yml).
// Só aceita o pedido com o segredo CRON_SECRET, para ninguém de fora a disparar.
export default {
  async fetch(request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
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
  },
};

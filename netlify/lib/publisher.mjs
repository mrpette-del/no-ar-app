import { select, update, rpc } from "./db.mjs";
import { decrypt, encrypt } from "./secrets.mjs";
import { MetaError, createContainer, containerStatus, publishContainer, publishToFacebook } from "./meta.mjs";
import { TikTokError, refreshTokens, startVideoPost, postStatus } from "./tiktok.mjs";
import * as ig from "./instagram.mjs";

const MAX_TRIES = 3;
const PROCESSING_TIMEOUT_MS = 30 * 60 * 1000;
const BATCH = 5;
const TERMINAL = ["done", "failed", "skipped"];
const LABEL = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };

const captionOf = (post) => [post.legenda, post.hashtags].filter(Boolean).join("\n\n");

// Cada rede avança sozinha por estados: pending -> processing -> done (ou failed / skipped).
// Falhas passageiras repetem-se na execução seguinte, até MAX_TRIES vezes.
function retry(st, message, keep = {}) {
  const tries = (st.tries || 0) + 1;
  if (tries >= MAX_TRIES) return { state: "failed", error: message, tries };
  return { ...st, ...keep, tries, error: message };
}

async function stepFacebook(post, st, ctx) {
  const meta = await ctx.meta();
  if (!meta) return { state: "failed", error: "Facebook não ligado." };
  try {
    return { state: "done", id: await publishToFacebook(meta.account, meta.token, post) };
  } catch (err) {
    return metaFailure(st, err, ctx);
  }
}

async function stepInstagram(post, st, ctx, now) {
  const direct = await ctx.instagram();
  const meta = direct ? null : await ctx.meta();
  if (!direct && (!meta || !meta.account.ig_user_id)) return { state: "failed", error: "Instagram não ligado." };
  const api = direct
    ? {
        create: () => ig.createContainer(direct.token, post),
        status: (id) => ig.containerStatus(direct.token, id),
        publish: (id) => ig.publishContainer(direct.token, id),
      }
    : {
        create: () => createContainer(meta.account, meta.token, post),
        status: (id) => containerStatus(meta.token, id),
        publish: (id) => publishContainer(meta.account, meta.token, id),
      };
  try {
    if (st.state === "pending") {
      const containerId = await api.create();
      st = { state: "processing", containerId, startedAt: now };
      if (post.tipo !== "Foto") return st; // os Reels demoram: fecha-se na próxima execução
      await ctx.sleep(3000);
    }
    const status = await api.status(st.containerId);
    if (status.code === "FINISHED") {
      return { state: "done", id: await api.publish(st.containerId) };
    }
    if (status.code === "ERROR" || status.code === "EXPIRED") {
      return retry({ state: "pending", tries: st.tries }, `O Instagram recusou o ficheiro (${status.detail || status.code}).`);
    }
    if (now - (st.startedAt || now) > PROCESSING_TIMEOUT_MS) {
      return retry({ state: "pending", tries: st.tries }, "O Instagram demorou demasiado a processar o ficheiro.");
    }
    return st;
  } catch (err) {
    if (direct && err instanceof ig.InstagramError && err.code === 190) {
      ctx.reconnectInstagram = true;
      return { state: "failed", error: "A ligação ao Instagram expirou. Volta a ligar a conta em Redes." };
    }
    return metaFailure(st, err, ctx);
  }
}

function metaFailure(st, err, ctx) {
  if (err instanceof MetaError && err.code === 190) {
    ctx.reconnectMeta = true;
    return { state: "failed", error: "A ligação à Meta expirou. Volta a ligar a conta nas Definições." };
  }
  return retry(st, err.message || "Erro ao publicar.");
}

async function stepTikTok(post, st, ctx, now) {
  if (post.tipo !== "Vídeo") return { state: "skipped", error: "O TikTok só aceita vídeos nesta versão." };
  const tt = await ctx.tiktok();
  if (!tt) return { state: "failed", error: "TikTok não ligado." };
  try {
    if (st.state === "pending") {
      const publishId = await startVideoPost(tt.token, post, captionOf(post));
      return { state: "processing", publishId, startedAt: now };
    }
    const status = await postStatus(tt.token, st.publishId);
    if (status.status === "PUBLISH_COMPLETE") return { state: "done", id: st.publishId };
    if (status.status === "FAILED") return { state: "failed", error: `O TikTok recusou o vídeo (${status.reason || "sem motivo"}).` };
    if (now - (st.startedAt || now) > PROCESSING_TIMEOUT_MS) return { state: "failed", error: "O TikTok demorou demasiado a processar o vídeo." };
    return st;
  } catch (err) {
    if (err instanceof TikTokError && err.reconnect) {
      ctx.reconnectTikTok = true;
      return { state: "failed", error: "A ligação ao TikTok expirou. Volta a ligar a conta nas Definições." };
    }
    if (err instanceof TikTokError && ["too_big", "media"].includes(err.code)) return { state: "failed", error: err.message };
    return retry(st, err.message || "Erro ao publicar no TikTok.");
  }
}

const STEPS = { instagram: stepInstagram, facebook: stepFacebook, tiktok: stepTikTok };

// Contexto de um utilizador: contas ligadas e tokens, carregados só se forem precisos.
function makeContext(userId, now, sleep) {
  const ctx = { sleep, reconnectMeta: false, reconnectTikTok: false, reconnectInstagram: false };
  let metaCache; let ttCache; let igCache;
  ctx.meta = async () => {
    if (metaCache === undefined) {
      const [account] = await select("social_accounts", `user_id=eq.${userId}`);
      metaCache = account && !account.needs_reconnect ? { account, token: decrypt(account.token_enc) } : null;
    }
    return metaCache;
  };
  ctx.instagram = async () => {
    if (igCache === undefined) {
      const [row] = await select("instagram_accounts", `user_id=eq.${userId}`);
      if (!row || row.needs_reconnect) { igCache = null; return igCache; }
      let token = decrypt(row.token_enc);
      const left = Date.parse(row.expires_at) - now;
      if (left < 7 * 86400000) { // renova quando faltam menos de 7 dias
        try {
          const fresh = await ig.refreshToken(token);
          token = fresh.access_token;
          await update("instagram_accounts", `user_id=eq.${userId}`, {
            token_enc: encrypt(token),
            expires_at: new Date(now + (fresh.expires_in || 5184000) * 1000).toISOString(),
          });
        } catch (err) {
          if (left <= 0 || (err instanceof ig.InstagramError && err.code === 190)) { ctx.reconnectInstagram = true; igCache = null; return igCache; }
        }
      }
      igCache = { row, token };
    }
    return igCache;
  };
  ctx.tiktok = async () => {
    if (ttCache === undefined) {
      const [row] = await select("tiktok_accounts", `user_id=eq.${userId}`);
      if (!row || row.needs_reconnect) { ttCache = null; return ttCache; }
      let token;
      if (Date.parse(row.access_expires_at) > now + 60000) {
        token = decrypt(row.access_enc);
      } else {
        try {
          const fresh = await refreshTokens(decrypt(row.refresh_enc));
          token = fresh.access_token;
          await update("tiktok_accounts", `user_id=eq.${userId}`, {
            access_enc: encrypt(fresh.access_token),
            refresh_enc: encrypt(fresh.refresh_token || decrypt(row.refresh_enc)),
            access_expires_at: new Date(now + fresh.expires_in * 1000).toISOString(),
            refresh_expires_at: new Date(now + (fresh.refresh_expires_in || 0) * 1000).toISOString(),
          });
        } catch (err) {
          if (err instanceof TikTokError && err.reconnect) ctx.reconnectTikTok = true;
          ttCache = null;
          return ttCache;
        }
      }
      ttCache = { row, token };
    }
    return ttCache;
  };
  return ctx;
}

function summarize(networks, results) {
  if (!networks.every((n) => TERMINAL.includes(results[n]?.state))) return null;
  const done = networks.filter((n) => results[n].state === "done");
  const problems = networks
    .filter((n) => results[n].state !== "done" && results[n].error)
    .map((n) => `${LABEL[n]}: ${results[n].error}`);
  return { status: done.length ? "published" : "failed", error: problems.join(" | ") || null };
}

async function work(post, now, sleep, summary) {
  const ctx = makeContext(post.user_id, now, sleep);
  const networks = post.networks?.length ? post.networks : ["instagram", "facebook"];
  const results = { ...(post.results || {}) };
  for (const n of networks) {
    const st = results[n] || { state: "pending" };
    if (TERMINAL.includes(st.state)) { results[n] = st; continue; }
    results[n] = await STEPS[n](post, st, ctx, now);
  }
  const fin = summarize(networks, results);
  await update("posts", `id=eq.${post.id}`, {
    results, status: fin ? fin.status : "processing", error: fin ? fin.error : null,
    ...(fin?.status === "published" ? { published_at: new Date(now).toISOString() } : {}),
  });
  if (ctx.reconnectMeta) await update("social_accounts", `user_id=eq.${post.user_id}`, { needs_reconnect: true });
  if (ctx.reconnectInstagram) await update("instagram_accounts", `user_id=eq.${post.user_id}`, { needs_reconnect: true });
  if (ctx.reconnectTikTok) await update("tiktok_accounts", `user_id=eq.${post.user_id}`, { needs_reconnect: true });
  if (fin) {
    if (fin.status === "published") summary.published++;
    else {
      summary.failed++;
      await rpc("refund_post", { p_user: post.user_id }).catch(() => {});
    }
  }
}

// Corre a cada poucos minutos: avança os posts em curso e arranca os que já chegaram à hora.
export async function runDue({ now = Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const summary = { started: 0, published: 0, failed: 0 };

  const processing = await select("posts", "status=eq.processing&order=started_at.asc&limit=10");
  for (const post of processing) await work(post, now, sleep, summary);

  const due = await select("posts", `status=eq.queued&publish_at=lte.${new Date(now).toISOString()}&order=publish_at.asc&limit=${BATCH}`);
  for (const post of due) {
    // Reserva o post: se outra execução o apanhou primeiro, a lista volta vazia.
    const claimed = await update("posts", `id=eq.${post.id}&status=eq.queued`, {
      status: "processing", attempts: post.attempts + 1, started_at: new Date(now).toISOString(), error: null, results: {},
    });
    if (!claimed.length) continue;
    summary.started++;
    await work(claimed[0], now, sleep, summary);
  }
  return summary;
}

import { select, update, rpc } from "./db.mjs";
import { decrypt } from "./secrets.mjs";
import { MetaError, createContainer, containerStatus, publishContainer, publishToFacebook } from "./meta.mjs";

const MAX_ATTEMPTS = 3;
const PROCESSING_TIMEOUT_MS = 30 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 60 * 1000;
const BATCH = 5;

async function failFinal(post, message) {
  await update("posts", `id=eq.${post.id}`, { status: "failed", error: message.slice(0, 300) });
  await rpc("refund_post", { p_user: post.user_id }).catch(() => {});
}

async function retryOrFail(post, message, now) {
  if (post.attempts >= MAX_ATTEMPTS) return failFinal(post, message);
  await update("posts", `id=eq.${post.id}`, {
    status: "queued", ig_container_id: null, error: message.slice(0, 300),
    publish_at: new Date(now + RETRY_DELAY_MS).toISOString(),
  });
}

async function loadAccount(userId) {
  const rows = await select("social_accounts", `user_id=eq.${userId}`);
  return rows[0] || null;
}

async function handleMetaError(post, account, err, now) {
  if (err instanceof MetaError && err.code === 190) {
    await update("social_accounts", `user_id=eq.${account.user_id}`, { needs_reconnect: true });
    return failFinal(post, "A ligação ao Instagram expirou. Volta a ligar a conta nas Definições.");
  }
  return retryOrFail(post, err.message || "Erro ao publicar.", now);
}

// Fecha um post cujo contentor já está a ser processado pelo Instagram.
async function advance(post, account, token, now) {
  let status;
  try {
    status = await containerStatus(token, post.ig_container_id);
  } catch (err) {
    return handleMetaError(post, account, err, now);
  }
  if (status.code === "FINISHED") {
    let mediaId;
    try {
      mediaId = await publishContainer(account, token, post.ig_container_id);
    } catch (err) {
      return handleMetaError(post, account, err, now);
    }
    let fbId = null;
    let fbError = "";
    try {
      fbId = await publishToFacebook(account, token, post);
    } catch (err) {
      fbError = `Instagram publicado, Facebook falhou: ${err.message}`.slice(0, 300);
    }
    await update("posts", `id=eq.${post.id}`, {
      status: "published", ig_media_id: mediaId, fb_post_id: fbId, error: fbError || null,
      published_at: new Date(now).toISOString(),
    });
    return "published";
  }
  if (status.code === "ERROR" || status.code === "EXPIRED") {
    return retryOrFail(post, `O Instagram recusou o ficheiro (${status.detail || status.code}).`, now);
  }
  if (post.started_at && now - Date.parse(post.started_at) > PROCESSING_TIMEOUT_MS) {
    return retryOrFail(post, "O Instagram demorou demasiado a processar o ficheiro.", now);
  }
  return "waiting";
}

// Corre a cada poucos minutos: fecha os posts em processamento e arranca os que já chegaram à hora.
export async function runDue({ now = Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const summary = { started: 0, published: 0, failed: 0 };

  const processing = await select("posts", "status=eq.processing&order=started_at.asc&limit=10");
  for (const post of processing) {
    const account = await loadAccount(post.user_id);
    if (!account) { await failFinal(post, "A conta de Instagram foi desligada."); summary.failed++; continue; }
    if (!post.ig_container_id) { await retryOrFail(post, "Publicação interrompida, vai tentar outra vez.", now); continue; }
    const token = decrypt(account.token_enc);
    if ((await advance(post, account, token, now)) === "published") summary.published++;
  }

  const due = await select("posts", `status=eq.queued&publish_at=lte.${new Date(now).toISOString()}&order=publish_at.asc&limit=${BATCH}`);
  for (const post of due) {
    // Reserva o post: se outra execução o apanhou primeiro, a lista volta vazia.
    const claimed = await update("posts", `id=eq.${post.id}&status=eq.queued`, {
      status: "processing", attempts: post.attempts + 1, started_at: new Date(now).toISOString(), error: null,
    });
    if (!claimed.length) continue;
    const current = claimed[0];
    const account = await loadAccount(current.user_id);
    if (!account || account.needs_reconnect) {
      await failFinal(current, "Instagram não ligado. Liga a conta nas Definições e volta a pôr o post na fila.");
      summary.failed++;
      continue;
    }
    const token = decrypt(account.token_enc);
    try {
      const containerId = await createContainer(account, token, current);
      const saved = await update("posts", `id=eq.${current.id}`, { ig_container_id: containerId });
      summary.started++;
      if (current.tipo === "Foto") {
        await sleep(3000);
        if ((await advance({ ...current, ...saved[0] }, account, token, now)) === "published") summary.published++;
      }
    } catch (err) {
      await handleMetaError(current, account, err, now);
    }
  }
  return summary;
}

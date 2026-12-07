// Cliente mínimo da API do TikTok (Login Kit + Content Posting API).
const API = "https://open.tiktokapis.com";
const MAX_VIDEO_BYTES = 64 * 1024 * 1024; // um só bloco; o TikTok aceita blocos de 5 a 64 MB

export class TikTokError extends Error {
  constructor(message, code, reconnect = false) {
    super(message);
    this.code = code;
    this.reconnect = reconnect;
  }
}

async function call(path, { token, json, form, method = "POST" } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  let body;
  if (form) { headers["content-type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(form); }
  else if (json) { headers["content-type"] = "application/json; charset=UTF-8"; body = JSON.stringify(json); }
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, headers, body });
  } catch {
    throw new TikTokError("Sem ligação ao TikTok.", "network");
  }
  const data = await res.json().catch(() => ({}));
  const code = data?.error?.code;
  if (!res.ok || (code && code !== "ok") || data?.error_description) {
    const bad = ["access_token_invalid", "invalid_grant", "scope_not_authorized"].includes(code || data?.error);
    throw new TikTokError(data?.error?.message || data?.error_description || `Erro do TikTok (${res.status}).`, code || data?.error || res.status, bad);
  }
  return data;
}

export async function exchangeCode(code, redirectUri) {
  return call("/v2/oauth/token/", { form: {
    client_key: process.env.TIKTOK_CLIENT_KEY, client_secret: process.env.TIKTOK_CLIENT_SECRET,
    code, grant_type: "authorization_code", redirect_uri: redirectUri,
  } });
}

export async function refreshTokens(refreshToken) {
  return call("/v2/oauth/token/", { form: {
    client_key: process.env.TIKTOK_CLIENT_KEY, client_secret: process.env.TIKTOK_CLIENT_SECRET,
    grant_type: "refresh_token", refresh_token: refreshToken,
  } });
}

export async function userInfo(token) {
  const data = await call("/v2/user/info/?fields=open_id,display_name", { token, method: "GET" });
  return data.data?.user || {};
}

// Inicia a publicação de um vídeo e envia o ficheiro. Devolve o publish_id.
// As apps ainda sem auditoria só podem publicar em privado; escolhemos a visibilidade mais aberta permitida.
export async function startVideoPost(token, post, caption) {
  const creator = await call("/v2/post/publish/creator_info/query/", { token });
  const options = creator.data?.privacy_level_options || [];
  const privacy = options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : options[0] || "SELF_ONLY";

  const media = await fetch(post.url);
  if (!media.ok) throw new TikTokError("Não foi possível obter o vídeo editado.", "media");
  const bytes = Buffer.from(await media.arrayBuffer());
  if (bytes.length > MAX_VIDEO_BYTES) throw new TikTokError("O vídeo é demasiado grande para o TikTok (máx. 64 MB).", "too_big");

  const init = await call("/v2/post/publish/video/init/", { token, json: {
    post_info: { title: caption.slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_comment: false, disable_stitch: false },
    source_info: { source: "FILE_UPLOAD", video_size: bytes.length, chunk_size: bytes.length, total_chunk_count: 1 },
  } });
  const { publish_id: publishId, upload_url: uploadUrl } = init.data || {};
  if (!publishId || !uploadUrl) throw new TikTokError("O TikTok não devolveu o endereço de envio.", "init");

  let up;
  try {
    up = await fetch(uploadUrl, { method: "PUT", headers: {
      "content-type": "video/mp4", "content-length": String(bytes.length),
      "content-range": `bytes 0-${bytes.length - 1}/${bytes.length}`,
    }, body: bytes });
  } catch {
    throw new TikTokError("Falha ao enviar o vídeo para o TikTok.", "upload");
  }
  if (!up.ok) throw new TikTokError(`O TikTok recusou o envio do vídeo (${up.status}).`, "upload");
  return publishId;
}

// PUBLISH_COMPLETE, FAILED ou ainda a processar.
export async function postStatus(token, publishId) {
  const data = await call("/v2/post/publish/status/fetch/", { token, json: { publish_id: publishId } });
  return { status: data.data?.status || "", reason: data.data?.fail_reason || "" };
}

// Cliente mínimo da API do Instagram com login do Instagram (não usa o Facebook).
const VERSION = () => process.env.META_GRAPH_VERSION || "v23.0";

export class InstagramError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function request(url, init) {
  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new InstagramError("Sem ligação ao Instagram.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error || data?.error_message) {
    const e = data?.error || {};
    throw new InstagramError(
      e.error_user_msg || e.message || data?.error_message || `Erro do Instagram (${res.status}).`,
      e.code ?? data?.code ?? res.status,
    );
  }
  return data;
}

async function igGraph(path, { method = "GET", params = {}, token } = {}) {
  const url = new URL(`https://graph.instagram.com/${VERSION()}/${path}`);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    (method === "GET" ? url.searchParams : body).set(k, String(v));
  }
  const headers = { authorization: `Bearer ${token}` };
  return request(url, method === "GET" ? { headers } : { method, body, headers });
}

// Troca o código do login por um token de curta duração.
export async function exchangeCode(code, redirectUri) {
  const body = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID,
    client_secret: process.env.INSTAGRAM_APP_SECRET,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
  });
  const data = await request("https://api.instagram.com/oauth/access_token", { method: "POST", body });
  return data.data?.[0] || data; // { access_token, user_id, permissions }
}

// Token de curta duração -> token de ~60 dias.
export function longLived(shortToken) {
  const url = new URL("https://graph.instagram.com/access_token");
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", process.env.INSTAGRAM_APP_SECRET);
  url.searchParams.set("access_token", shortToken);
  return request(url);
}

// Renova um token de 60 dias (só depois de 24 h e antes de expirar).
export function refreshToken(token) {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  return request(url);
}

export function profile(token) {
  return igGraph("me", { params: { fields: "user_id,username,account_type" }, token });
}

const captionOf = (post) => [post.legenda, post.hashtags].filter(Boolean).join("\n\n");

export async function createContainer(token, post) {
  const isVideo = post.tipo === "Vídeo";
  const data = await igGraph("me/media", {
    method: "POST",
    token,
    params: isVideo
      ? { media_type: "REELS", video_url: post.url, caption: captionOf(post), share_to_feed: "true" }
      : { image_url: post.url, caption: captionOf(post) },
  });
  return data.id;
}

export async function containerStatus(token, containerId) {
  const data = await igGraph(containerId, { params: { fields: "status_code,status" }, token });
  return { code: data.status_code, detail: data.status || "" };
}

export async function publishContainer(token, containerId) {
  const data = await igGraph("me/media_publish", { method: "POST", params: { creation_id: containerId }, token });
  return data.id;
}

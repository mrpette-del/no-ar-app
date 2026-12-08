// Cliente mínimo da Graph API da Meta (Instagram + Facebook).
const VERSION = () => process.env.META_GRAPH_VERSION || "v23.0";

export class MetaError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

export async function graph(path, { method = "GET", params = {} } = {}) {
  const url = new URL(`https://graph.facebook.com/${VERSION()}/${path}`);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    (method === "GET" ? url.searchParams : body).set(k, String(v));
  }
  let res;
  try {
    res = await fetch(url, method === "GET" ? undefined : { method, body });
  } catch {
    throw new MetaError("Sem ligação à Meta.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error) {
    const e = data?.error || {};
    throw new MetaError(e.error_user_msg || e.message || `Erro da Meta (${res.status}).`, e.code ?? res.status);
  }
  return data;
}

const captionOf = (post) => [post.legenda, post.hashtags].filter(Boolean).join("\n\n");

// 1.º passo: pede ao Instagram para ir buscar o ficheiro. Devolve o id do "contentor".
export async function createContainer(account, token, post) {
  const isVideo = post.tipo === "Vídeo";
  const data = await graph(`${account.ig_user_id}/media`, {
    method: "POST",
    params: isVideo
      ? { media_type: "REELS", video_url: post.url, caption: captionOf(post), share_to_feed: "true", access_token: token }
      : { image_url: post.url, caption: captionOf(post), access_token: token },
  });
  return data.id;
}

// FINISHED, IN_PROGRESS, ERROR, EXPIRED ou PUBLISHED.
export async function containerStatus(token, containerId) {
  const data = await graph(containerId, { params: { fields: "status_code,status", access_token: token } });
  return { code: data.status_code, detail: data.status || "" };
}

// 2.º passo: publica o contentor já processado.
export async function publishContainer(account, token, containerId) {
  const data = await graph(`${account.ig_user_id}/media_publish`, {
    method: "POST", params: { creation_id: containerId, access_token: token },
  });
  return data.id;
}

// Publica também na página de Facebook. Uma falha aqui não anula a publicação no Instagram.
export async function publishToFacebook(account, token, post) {
  const isVideo = post.tipo === "Vídeo";
  const data = await graph(`${account.fb_page_id}/${isVideo ? "videos" : "photos"}`, {
    method: "POST",
    params: isVideo
      ? { file_url: post.url, description: captionOf(post), access_token: token }
      : { url: post.url, caption: captionOf(post), published: "true", access_token: token },
  });
  return data.id || data.post_id;
}

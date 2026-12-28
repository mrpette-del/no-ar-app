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

// Carrossel do Instagram: um contentor por foto e depois um contentor "pai" com todos.
export async function createCarousel(mediaPath, token, post) {
  const urls = (post.urls || []).slice(0, 10);
  if (urls.length < 2) throw new MetaError("O carrossel precisa de pelo menos 2 fotos.", 0);
  const children = [];
  for (const u of urls) {
    const c = await graph(mediaPath, { method: "POST", params: { image_url: u, is_carousel_item: "true", access_token: token } });
    children.push(c.id);
  }
  const parent = await graph(mediaPath, {
    method: "POST",
    params: { media_type: "CAROUSEL", children: children.join(","), caption: captionOf(post), access_token: token },
  });
  return parent.id;
}

// 1.º passo: pede ao Instagram para ir buscar o ficheiro. Devolve o id do "contentor".
export async function createContainer(account, token, post) {
  if (post.tipo === "Carrossel") return createCarousel(`${account.ig_user_id}/media`, token, post);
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
  if (post.tipo === "Carrossel") {
    // Várias fotos num só post: carrega cada uma sem publicar e depois junta-as.
    const ids = [];
    for (const u of (post.urls || []).slice(0, 10)) {
      const ph = await graph(`${account.fb_page_id}/photos`, { method: "POST", params: { url: u, published: "false", access_token: token } });
      ids.push(ph.id);
    }
    const params = { message: captionOf(post), access_token: token };
    ids.forEach((id, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
    const feed = await graph(`${account.fb_page_id}/feed`, { method: "POST", params });
    return feed.id;
  }
  const isVideo = post.tipo === "Vídeo";
  const data = await graph(`${account.fb_page_id}/${isVideo ? "videos" : "photos"}`, {
    method: "POST",
    params: isVideo
      ? { file_url: post.url, description: captionOf(post), access_token: token }
      : { url: post.url, caption: captionOf(post), published: "true", access_token: token },
  });
  return data.id || data.post_id;
}

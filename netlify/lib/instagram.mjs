// Instagram com login unificado da Meta: o cliente entra com a conta do Instagram
// (sem Página do Facebook). Token de utilizador de sistema, API em graph.facebook.com.
import { graph, MetaError, createCarousel } from "./meta.mjs";

export { MetaError as InstagramError };

// Troca o código do login pelo token (não expira enquanto o cliente não remover a app).
export async function exchangeCode(code, redirectUri) {
  return graph("oauth/access_token", {
    params: {
      client_id: process.env.META_APP_ID,
      client_secret: process.env.META_APP_SECRET,
      redirect_uri: redirectUri,
      code,
    },
  });
}

// Contas profissionais do Instagram que o cliente partilhou com a app.
export async function accounts(token) {
  const data = await graph("me/assigned_instagram_accounts", {
    params: { fields: "id,username", access_token: token },
  });
  return data.data || [];
}

const captionOf = (post) => [post.legenda, post.hashtags].filter(Boolean).join("\n\n");

export async function createContainer(token, igId, post) {
  if (post.tipo === "Carrossel") return createCarousel(`${igId}/media`, token, post);
  const isVideo = post.tipo === "Vídeo";
  const data = await graph(`${igId}/media`, {
    method: "POST",
    params: isVideo
      ? { media_type: "REELS", video_url: post.url, caption: captionOf(post), share_to_feed: "true", access_token: token }
      : { image_url: post.url, caption: captionOf(post), access_token: token },
  });
  return data.id;
}

export async function containerStatus(token, containerId) {
  const data = await graph(containerId, { params: { fields: "status_code,status", access_token: token } });
  return { code: data.status_code, detail: data.status || "" };
}

export async function publishContainer(token, igId, containerId) {
  const data = await graph(`${igId}/media_publish`, { method: "POST", params: { creation_id: containerId, access_token: token } });
  return data.id;
}

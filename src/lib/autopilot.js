import { montageUrl } from "./montage.js";
import { musicParts, assetSeconds } from "./music.js";
import { slideshowUrl } from "./slideshow.js";
import { formatDateTime } from "./i18n.js";
// Lógica do Modo Automático: upload para o Cloudinary, edição aplicada ao ficheiro final
// e chamadas às funções do servidor (autenticadas com a sessão do utilizador).
import { accessToken } from "./supabase.js";

export const EMPTY_PROFILE = {
  nome: "",
  descricao: "",
  tom: "direto e próximo",
  nichos: [],
  cta: "",
  pontosChave: "",
  hashtagsBase: "",
  maxFrases: 4,
};

// Exemplo para os novos utilizadores verem como preencher o perfil. Pode ser alterado à vontade.
export const PROFILE_PRESETS = [
  {
    id: "exemplo",
    label: "Ver exemplo",
    profile: {
      nome: "Oficina Exemplo",
      descricao: "Oficina portuguesa de restauro de motas clássicas. Trabalhos de pintura, mecânica e acabamentos.",
      tom: "direto e próximo, com um toque nostálgico",
      nichos: ["Motas", "Clássicos"],
      cta: "Pede orçamento por mensagem.",
      pontosChave: "Destacar o acabamento e a transformação da peça. Mencionar o tipo de trabalho feito (termolacagem, decapagem, polimento).",
      hashtagsBase: "#restauro #motasclassicas #portugal",
      maxFrases: 4,
    },
  },
];

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sem espaço ou modo privado: a app continua a funcionar sem guardar */
  }
}

// Só os posts já editados e por aprovar sobrevivem a um refresh. Os aprovados vivem no servidor.
// A chave inclui o utilizador para que dois utilizadores no mesmo telemóvel não vejam os posts um do outro.
const itemsKey = (userId) => `noar.autopilot.items.v2.${userId}`;

// Rascunhos: cada post fica guardado assim que o ficheiro chega ao Cloudinary, mesmo antes de a IA acabar.
// Ao reabrir a app, os que estavam a meio ficam como rascunho, prontos a retomar com "Tentar outra vez".
export function loadItems(userId) {
  const items = readStorage(itemsKey(userId), []);
  if (!Array.isArray(items)) return [];
  return items
    .filter((i) => i.asset && ["ready", "error", "analyzing", "editing", "uploading"].includes(i.status))
    .map((i) => {
      const preview = i.finalUrl || (i.localUrl && !String(i.localUrl).startsWith("blob:") ? i.localUrl : analysisUrl(i.asset));
      if (i.status === "ready") return { ...i, localUrl: preview };
      return {
        ...i, localUrl: preview, status: "error", draft: true,
        error: "Rascunho guardado. Carrega em \"Tentar outra vez\" para continuar.",
      };
    });
}
export function saveItems(userId, items) {
  const keep = items.filter((i) => i.asset && ["ready", "error", "analyzing", "editing", "uploading"].includes(i.status)).slice(0, 40);
  writeStorage(itemsKey(userId), keep.map(({ file, ...rest }) => rest));
}

export function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Aceita milissegundos ou texto ISO; mostra na hora do telemóvel.
export function formatSlot(value) {
  return formatDateTime(value);
}

/* ---------- servidor ---------- */

export async function callApi(path, body, method = "POST") {
  const token = await accessToken();
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error("Sem ligação ao servidor da app.");
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!response.ok) {
    const err = new Error(data?.error || `Erro do servidor (${response.status}).`);
    err.status = response.status;
    throw err;
  }
  return data;
}

/* ---------- Cloudinary ---------- */

const MAX_IMAGE_BYTES = 9 * 1024 * 1024; // o plano gratuito do Cloudinary aceita imagens até 10 MB

async function shrinkImageIfNeeded(file) {
  const resizable = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (file.size <= MAX_IMAGE_BYTES || !resizable || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

const CHUNK_BYTES = 6 * 1024 * 1024; // o Cloudinary exige pelo menos 5 MB por pedaço
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Envia um pedido ao Cloudinary; falhas de rede (comuns no telemóvel) repetem até 3 vezes.
async function postForm(url, form, headers, onProgress) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(1500 * attempt);
    try {
      return await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        for (const [k, v] of Object.entries(headers || {})) xhr.setRequestHeader(k, v);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) onProgress?.(e.loaded / e.total);
        };
        xhr.onerror = () => reject(Object.assign(new Error("Falha na ligação durante o envio do ficheiro."), { retry: true }));
        xhr.ontimeout = xhr.onerror;
        xhr.onload = () => {
          let data = null;
          try { data = JSON.parse(xhr.responseText); } catch { /* sem JSON */ }
          if (xhr.status >= 200 && xhr.status < 300) resolve(data || {});
          else reject(Object.assign(new Error(data?.error?.message || `O envio falhou (${xhr.status}).`), { retry: xhr.status >= 500 }));
        };
        xhr.send(form);
      });
    } catch (err) {
      lastError = err;
      if (!err.retry) break;
    }
  }
  throw lastError;
}

export async function uploadToCloudinary(file, onProgress) {
  const sign = await callApi("/api/sign-upload", {});
  const toSend = file.type.startsWith("image/") ? await shrinkImageIfNeeded(file) : file;
  const url = `https://api.cloudinary.com/v1_1/${sign.cloudName}/auto/upload`;
  const params = () => {
    const form = new FormData();
    form.append("api_key", sign.apiKey);
    form.append("timestamp", String(sign.timestamp));
    form.append("folder", sign.folder);
    form.append("signature", sign.signature);
    return form;
  };

  let result;
  if (toSend.size <= CHUNK_BYTES * 1.5) {
    const form = params();
    form.append("file", toSend);
    result = await postForm(url, form, null, onProgress);
  } else {
    // Ficheiros grandes (vídeos) vão aos pedaços: se a rede falhar, só se repete o pedaço.
    const uploadId = makeId();
    const total = toSend.size;
    for (let start = 0; start < total; start += CHUNK_BYTES) {
      const end = Math.min(start + CHUNK_BYTES, total);
      const form = params();
      form.append("file", toSend.slice(start, end), toSend.name || "video.mp4");
      result = await postForm(
        url, form,
        { "X-Unique-Upload-Id": uploadId, "Content-Range": `bytes ${start}-${end - 1}/${total}` },
        (p) => onProgress?.((start + p * (end - start)) / total),
      );
    }
  }
  if (!result?.public_id) throw new Error("O envio falhou. Tenta outra vez.");

  return {
    cloudName: sign.cloudName,
    publicId: result.public_id,
    resourceType: result.resource_type === "video" ? "video" : "image",
    duration: result.duration || 0,
  };
}

// Formatos aceites pelas redes: foto 4:5 em JPG, vídeo (Reel) 9:16 em MP4 H.264.
export const OUTPUT = {
  image: { aspect: "4:5", width: 1080, ext: "jpg" },
  video: { aspect: "9:16", width: 1080, ext: "mp4" },
};

function effectParts(edicao) {
  const parts = [];
  if (edicao?.brilho) parts.push(`e_brightness:${edicao.brilho}`);
  if (edicao?.contraste) parts.push(`e_contrast:${edicao.contraste}`);
  if (edicao?.saturacao) parts.push(`e_saturation:${edicao.saturacao}`);
  return parts;
}

// URL do ficheiro final, já recortado e com a edição aplicada. É este endereço que vai para a fila.
export function finalUrl(asset, edicao, music, musicVariant = 0, strip, preview = false) {
  const audio = asset.resourceType === "video" ? musicParts(music, assetSeconds(asset), musicVariant, strip) : [];
  if (asset.slides?.length) return slideshowUrl(asset, audio, preview);
  if (asset.segments?.length) return montageUrl(asset, [...effectParts(edicao), ...audio], preview);
  const { cloudName, publicId, resourceType } = asset;
  const out = OUTPUT[resourceType];
  // Nos vídeos o recorte automático por conteúdo (g_auto) é muito lento: corta-se pelo centro.
  const crop = `ar_${out.aspect},c_fill,${resourceType === "video" ? "g_center" : "g_auto"},w_${preview && resourceType === "video" ? 540 : out.width}`;
  const quality = resourceType === "video" ? (preview ? "q_auto:low,vc_h264,ac_aac" : "q_auto,vc_h264,ac_aac") : "q_auto:good,f_jpg";
  const chain = [crop, ...effectParts(edicao), ...audio, quality].join("/");
  return `https://res.cloudinary.com/${cloudName}/${resourceType}/upload/${chain}/${publicId}.${out.ext}`;
}

// Imagem pequena (foto, ou um fotograma do vídeo) que a IA analisa.
export function analysisUrl(asset) {
  const { cloudName, resourceType } = asset;
  let { publicId } = asset;
  let frame = resourceType === "video" ? "so_1," : "";
  if (asset.segments?.length) {
    const s = asset.segments[0];
    publicId = s.publicId;
    frame = `so_${(s.start + Math.min(1, s.dur / 2)).toFixed(1)},`;
  }
  return `https://res.cloudinary.com/${cloudName}/${resourceType}/upload/${frame}c_limit,w_1000,q_auto,f_jpg/${publicId}.jpg`;
}

// O Cloudinary gera o ficheiro editado no primeiro pedido; os vídeos podem demorar.
// Esperamos aqui para que o Instagram e o Facebook já o encontrem pronto.
export async function waitForAsset(url, resourceType, { timeoutMs = 180000, intervalMs = 3000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { method: resourceType === "video" ? "HEAD" : "GET", cache: "no-store" });
      if (response.ok) return true;
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) {
        let reason = "";
        try { reason = response.headers.get("x-cld-error") || ""; } catch { /* sem acesso ao cabeçalho */ }
        throw new Error(`O ficheiro editado não pôde ser gerado (${response.status}).${reason ? ` ${reason}` : ""}`);
      }
    } catch (err) {
      if (String(err.message).startsWith("O ficheiro editado")) throw err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error("O ficheiro editado demorou demasiado a ficar pronto.");
}

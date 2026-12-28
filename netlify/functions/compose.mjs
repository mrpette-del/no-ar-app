import { requireUser, readJson, json, fail, clamp, cleanText } from "../lib/shared.mjs";
import { loadProfile, planInfo } from "../lib/account.mjs";
import { rpc } from "../lib/db.mjs";
import { montageUrl } from "../../src/lib/montage.js";

const DEFAULT_MODEL = "claude-sonnet-5-5";
const TARGETS = [15, 30, 45, 60];
const MAX_VIDEOS = 8;
const MAX_FRAMES = 24;
const MIN_SEG = 1.5;
const MAX_SEG = 8;

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

// Fotogramas espalhados por cada vídeo, para a IA ver o que há em cada um.
function sampleTimes(duration, perVideo) {
  const n = Math.max(2, Math.min(perVideo, Math.ceil(duration / 1.5)));
  return Array.from({ length: n }, (_, i) => Math.round(((duration * (i + 0.5)) / n) * 10) / 10);
}

// Valida e corrige o que a IA devolveu: só excertos dentro de cada vídeo, com duração razoável
// e com o total próximo do pedido.
export function cleanSegments(raw, videos, target) {
  // 1) candidatos válidos, pela ordem que a IA escolheu
  const cands = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    const vi = Math.round(Number(s?.video)) - 1;
    const v = videos[vi];
    if (!v) continue;
    const start = Math.max(0, Number(s.inicio));
    if (!Number.isFinite(start) || start >= v.duration - 0.5) continue;
    const dur = Math.min(Number(s.duracao), MAX_SEG, v.duration - start);
    if (!Number.isFinite(dur) || dur < MIN_SEG) continue;
    cands.push({ vi, v, start, dur });
  }
  // 2) escolhe respeitando o total, mas reservando espaço para que TODOS os vídeos entrem
  const pending = new Set(cands.map((c) => c.vi));
  const chosen = [];
  let total = 0;
  for (const c of cands) {
    if (chosen.length >= 14) break;
    const represented = !pending.has(c.vi);
    const reserve = MIN_SEG * (pending.size - (represented ? 0 : 1));
    let dur = c.dur;
    if (total + dur + reserve > target + 1) dur = target + 1 - total - reserve;
    if (dur < MIN_SEG) continue;
    chosen.push({ ...c, dur });
    total += dur;
    pending.delete(c.vi);
  }
  // 3) a montagem segue a ordem dos vídeos inseridos (e o tempo dentro de cada um)
  return chosen
    .sort((a, b) => a.vi - b.vi || a.start - b.start)
    .map((c) => ({ publicId: c.v.publicId, start: Math.round(c.start * 10) / 10, dur: Math.round(c.dur * 10) / 10 }));
}

export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail("O servidor não tem ANTHROPIC_API_KEY configurada.", 500);
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
  if (!cloud) return fail("O servidor não tem as variáveis do Cloudinary configuradas.", 500);

  const body = await readJson(req);
  if (!body) return fail("Pedido inválido.");

  // Música: o servidor pede ao Cloudinary a informação de cada variante e diz quais têm mesmo áudio.
  if (Array.isArray(body.mix)) {
    const results = await Promise.all(body.mix.slice(0, 4).map(async (u) => {
      const url = String(u || "");
      const i = url.indexOf("/no-ar/", url.indexOf("/video/upload/"));
      if (!url.startsWith(`https://res.cloudinary.com/${cloud}/`) || i < 0) return { ok: false, reason: "endereço inválido" };
      const infoUrl = `${url.slice(0, i)}/fl_getinfo${url.slice(i).replace(/\.mp4$/, ".json")}`;
      try {
        const r = await fetch(infoUrl, { signal: AbortSignal.timeout(45000) });
        if (!r.ok) return { ok: false, status: r.status, reason: r.headers.get("x-cld-error") || "" };
        const j = await r.json().catch(() => ({}));
        const audio = j?.output?.audio || j?.audio || null;
        return { ok: true, audio: Boolean(audio && Object.keys(audio).length), status: 200, info: JSON.stringify({ out: j?.output?.audio || null, inp: j?.input?.audio || null }).slice(0, 200) };
      } catch (e) {
        return { ok: false, reason: String(e?.message || e) };
      }
    }));
    return json({ results });
  }

  // Diagnóstico: o servidor testa um endereço do Cloudinary e devolve o motivo da recusa.
  if (typeof body.probe === "string") {
    if (!body.probe.startsWith(`https://res.cloudinary.com/${cloud}/`)) return fail("Endereço inválido.");
    try {
      const r = await fetch(body.probe, { method: "GET", headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(40000) });
      return json({ status: r.status, reason: r.headers.get("x-cld-error") || "" });
    } catch (e) {
      return json({ status: 0, reason: String(e?.message || e) });
    }
  }

  const target = TARGETS.includes(Number(body.target)) ? Number(body.target) : 30;
  const list = Array.isArray(body.videos) ? body.videos.slice(0, MAX_VIDEOS) : [];
  const videos = list.map((v) => ({ publicId: String(v?.publicId || ""), duration: Number(v?.duration) }));
  if (videos.length < 1) return fail("Escolhe pelo menos 1 vídeo.");
  for (const v of videos) {
    if (!v.publicId.startsWith(`no-ar/${user.id}/`) || /[^\w\-./]/.test(v.publicId) || !(v.duration > 1)) {
      return fail("Um dos vídeos não é válido ou não está na tua pasta do Cloudinary.");
    }
  }

  const stored = await loadProfile(user.id);
  const plan = planInfo(stored);
  if (plan.id === "expired") return fail("A tua subscrição expirou. Renova para continuar.", 402);
  const b = stored?.business || {};
  if (!b.nome) return fail("Preenche o perfil do negócio nas Definições antes de gerar legendas.", 400);

  const allowed = await rpc("consume_quota", { p_user: user.id, p_kind: "ai", p_limit: plan.limits.ai });
  if (!allowed) return fail("Chegaste ao limite de análises do teu plano.", 402);
  const refund = () => rpc("refund_ai", { p_user: user.id }).catch(() => {});

  const perVideo = Math.floor(MAX_FRAMES / videos.length);
  const content = [];
  videos.forEach((v, i) => {
    sampleTimes(v.duration, perVideo).forEach((t) => {
      content.push({ type: "text", text: `Vídeo ${i + 1} (dura ${v.duration.toFixed(1)} s) · fotograma aos ${t.toFixed(1)} s:` });
      content.push({ type: "image", source: { type: "url", url: `https://res.cloudinary.com/${cloud}/video/upload/so_${t.toFixed(1)},c_limit,w_480,q_auto,f_jpg/${v.publicId}.jpg` } });
    });
  });
  content.push({ type: "text", text: "Escolhe os melhores excertos e responde com o JSON pedido." });

  const system = [
    `És o editor de vídeo de ${cleanText(b.nome, 120)}${b.descricao ? ` (${cleanText(b.descricao, 300)})` : ""}.`,
    `Recebes fotogramas de ${videos.length} vídeo(s) do negócio. Cria UM Reel vertical, com cerca de ${target} segundos no total, juntando os melhores excertos.`,
    "Regras: começa pelo momento mais forte para prender quem vê; depois conta uma pequena história (antes → trabalho → resultado, se fizer sentido); termina com o melhor plano final.",
    `Cada excerto dura entre ${MIN_SEG} e ${MAX_SEG} segundos e tem de ficar dentro do vídeo (inicio + duracao <= duração do vídeo). Usa vários vídeos, evita repetir o mesmo plano e não incluas partes tremidas, escuras ou paradas.`,
    "Os fotogramas são só amostras: um excerto pode começar um pouco antes ou depois do instante visto.",
    'Responde APENAS com JSON válido, sem markdown: {"segmentos":[{"video":1,"inicio":0.0,"duracao":3.0}]} (video = número do vídeo, a partir de 1; segmentos pela ordem em que aparecem no Reel).',
  ].join("\n");

  let apiResponse;
  try {
    apiResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
        max_tokens: 1200,
        system,
        messages: [{ role: "user", content }],
      }),
    });
  } catch {
    await refund();
    return fail("Não foi possível contactar a API da Anthropic.", 502);
  }
  if (!apiResponse.ok) {
    await refund();
    return fail(`A API da Anthropic respondeu com erro ${apiResponse.status}.`, 502);
  }

  const data = await apiResponse.json();
  const text = (data.content || []).map((p) => (p.type === "text" ? p.text : "")).join("");
  const segments = cleanSegments(extractJson(text)?.segmentos, videos, target);
  if (segments.length < 1) {
    await refund();
    return fail("A IA não conseguiu escolher excertos. Tenta outra vez.", 502);
  }

  // Confirma já aqui que o Cloudinary aceita a junção; se recusar, mostra o motivo exato.
  try {
    const probe = await fetch(montageUrl({ cloudName: cloud, segments }), { method: "HEAD", signal: AbortSignal.timeout(40000) });
    if ([400, 401, 403, 404].includes(probe.status)) {
      await refund();
      const reason = probe.headers.get("x-cld-error") || "sem detalhe";
      return fail(`O Cloudinary recusou juntar os vídeos (${probe.status}): ${reason}`, 502);
    }
  } catch { /* sem resposta a tempo: segue, a app espera pelo ficheiro */ }

  return json({ cloudName: cloud, segments, seconds: Math.round(segments.reduce((a, s) => a + s.dur, 0)) });
};

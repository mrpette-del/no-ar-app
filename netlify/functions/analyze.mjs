import { requireUser, readJson, json, fail, clamp, cleanText, normalizeHashtags } from "../lib/shared.mjs";
import { loadProfile, planInfo } from "../lib/account.mjs";
import { rpc } from "../lib/db.mjs";

const LANG_NAMES = {
  pt: "português de Portugal", en: "inglês", fr: "francês", es: "espanhol", it: "italiano",
  ru: "russo", zh: "chinês simplificado", ja: "japonês",
};

// Estrutura por defeito (emotiva); cada template pode definir a sua.
export const DEFAULT_ESTRUTURA = [
  "1) Frase de abertura forte, que mostre a transformação do antes para o depois, a terminar com um emoji como 🔥.",
  "2) Uma ou duas frases sobre a peça ou o trabalho mostrado e o resultado, com cuidado e paixão.",
  '3) Uma frase emocional que começa por "Porque" e liga o objeto a uma história, uma paixão ou uma memória.',
  '4) Uma linha com 3 serviços ou valores do negócio, começada por 🔴 e separados por " | ".',
  "5) Uma linha começada por 📩 a convidar a enviar mensagem para saber o que o negócio pode fazer.",
  "6) Uma frase final curta e memorável, que feche a ideia da história.",
  'Trata o cliente por "o seu / a sua" (tratamento formal, ou o equivalente natural na língua escolhida). Poucos emojis, só os indicados.',
].join("\n");

const DEFAULT_MODEL = "claude-sonnet-5-5";

function buildSystemPrompt(profile, mediaType) {
  const niches = Array.isArray(profile.nichos) ? profile.nichos.filter(Boolean) : [];
  const lines = [
    `És o gestor de redes sociais de ${profile.nome || "um negócio português"}.`,
    profile.descricao ? `Sobre o negócio: ${profile.descricao}` : "",
    `Escreves a legenda e as hashtags em ${LANG_NAMES[profile.idioma] || LANG_NAMES.pt}, em tom ` + (profile.tom || "direto e próximo") + ", sem soar corporativo.",
    niches.length
      ? `Nichos do negócio: ${niches.join(", ")}. Escolhe o nicho que melhor descreve o conteúdo (exatamente um destes nomes) ou "" se nenhum servir.`
      : 'O negócio não definiu nichos: devolve "" em "nicho".',
    "Estrutura da legenda: escreve estas partes por ordem, cada uma numa linha própria e separadas por uma linha em branco (usa \\n\\n no JSON):",
    (profile.estrutura && profile.estrutura.trim()) || DEFAULT_ESTRUTURA,
    profile.cta ? `Chamada para ação do negócio (usa-a na parte do contacto, podes adaptar a redação): ${profile.cta}` : "",
    profile.pontosChave ? `Pontos-chave que a legenda deve cumprir sempre que fizerem sentido para o conteúdo: ${profile.pontosChave}` : "",
    "Regras fixas: nunca indiques preços nem prazos; nunca nomeies clientes; não inventes detalhes que não se vejam na imagem nem estejam descritos acima (marca, modelo, ano, material).",
    mediaType === "video"
      ? "A imagem recebida é um fotograma de um vídeo: escreve a legenda para o vídeo."
      : "A imagem recebida é a fotografia a publicar.",
    "",
    "Edição: sugere ajustes SUAVES para melhorar a imagem sem a falsear (o trabalho tem de parecer real). Valores inteiros:",
    "- brilho entre -15 e 15, contraste entre -10 e 25, saturacao entre -20 e 30. Usa 0 se a imagem já estiver boa.",
    "- estilo: 2 a 4 palavras que resumem o ajuste (por exemplo \"Contraste e cor realçados\").",
    "",
    'Responde APENAS com JSON válido, sem markdown: {"nicho":"","legenda":"","hashtags":"","edicao":{"brilho":0,"contraste":0,"saturacao":0,"estilo":""}}',
    profile.hashtagsBase
      ? `As hashtags devem ser 8 a 10: junta às seguintes (se fizerem sentido) outras do nicho e de Portugal: ${profile.hashtagsBase}`
      : "As hashtags devem ser 8 a 10, metade do nicho e metade de Portugal.",
  ];
  return lines.filter(Boolean).join("\n");
}

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1) return null;
  if (end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      /* continua: tenta recuperar a legenda */
    }
  }
  // Resposta cortada ou com JSON mal formado: recupera a legenda (e as hashtags, se existirem).
  const grab = (key) => {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`));
    if (!m) return "";
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"');
    }
  };
  const legenda = grab("legenda");
  if (!legenda.trim()) return null;
  return { legenda, hashtags: grab("hashtags"), nicho: grab("nicho"), edicao: {} };
}

export default async (req) => {
  if (req.method !== "POST") return fail("Método não permitido.", 405);
  const { user, denied } = await requireUser(req);
  if (denied) return denied;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail("O servidor não tem ANTHROPIC_API_KEY configurada.", 500);

  const body = await readJson(req);
  if (!body) return fail("Pedido inválido.");

  // A imagem tem de estar na pasta Cloudinary deste utilizador.
  // Ou então uma miniatura JPEG enviada diretamente pela app (modo manual: mais rápido).
  const imageData = typeof body.imageData === "string" ? body.imageData : "";
  const imageUrl = String(body.imageUrl || "");
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
  if (imageData) {
    if (imageData.length > 2_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(imageData)) return fail("A imagem não é válida.");
  } else if (!cloud || !imageUrl.startsWith(`https://res.cloudinary.com/${cloud}/`) || !imageUrl.includes(`/no-ar/${user.id}/`)) {
    return fail("A imagem tem de estar alojada na tua pasta do Cloudinary.");
  }

  const stored = await loadProfile(user.id);
  const plan = planInfo(stored);
  if (plan.id === "expired") return fail("A tua subscrição expirou. Renova para continuar.", 402);
  // Cada post pode usar um template diferente do ativo.
  const tpl = (stored?.business?.templates || []).find((t) => t.id === body.templateId);
  const b = tpl ? { ...(stored?.business || {}), ...tpl } : (stored?.business || {});
  if (!b.nome) return fail("Preenche o perfil do negócio nas Definições antes de gerar legendas.", 400);

  const mediaType = body.mediaType === "video" ? "video" : "image";
  const profile = {
    idioma: LANG_NAMES[b.idioma] ? b.idioma : "pt",
    nome: cleanText(b.nome, 120),
    descricao: cleanText(b.descricao, 600),
    tom: cleanText(b.tom, 120),
    nichos: (Array.isArray(b.nichos) ? b.nichos : []).map((n) => cleanText(n, 60)).slice(0, 12),
    cta: cleanText(b.cta, 200),
    pontosChave: cleanText(b.pontosChave, 600),
    estrutura: cleanText(b.estrutura, 900),
    hashtagsBase: cleanText(b.hashtagsBase, 300),
    maxFrases: b.maxFrases,
  };

  const allowed = await rpc("consume_quota", { p_user: user.id, p_kind: "ai", p_limit: plan.limits.ai });
  if (!allowed) return fail("Chegaste ao limite de análises do teu plano.", 402);
  const refund = () => rpc("refund_ai", { p_user: user.id }).catch(() => {});

  let apiResponse;
  try {
    apiResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
        max_tokens: 2500,
        system: buildSystemPrompt(profile, mediaType),
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: imageData ? { type: "base64", media_type: "image/jpeg", data: imageData } : { type: "url", url: imageUrl } },
              { type: "text", text: "Analisa a imagem e responde com o JSON pedido." },
            ],
          },
        ],
      }),
    });
  } catch {
    await refund();
    return fail("Não foi possível contactar a API da Anthropic.", 502);
  }

  if (!apiResponse.ok) {
    await refund();
    const detail = await apiResponse.text().catch(() => "");
    console.error("analyze: Anthropic", apiResponse.status, detail.slice(0, 300));
    return fail(`A API da Anthropic respondeu com erro ${apiResponse.status}.`, 502);
  }

  const data = await apiResponse.json();
  const text = (data.content || []).map((b) => (b.type === "text" ? b.text : "")).join("");
  const parsed = extractJson(text);
  if (!parsed || typeof parsed.legenda !== "string" || !parsed.legenda.trim()) {
    await refund();
    return fail("A IA não devolveu uma legenda utilizável. Tenta outra vez.", 502);
  }

  const nicho = profile.nichos.includes(parsed.nicho) ? parsed.nicho : "";
  return json({
    nicho,
    legenda: cleanText(parsed.legenda, 1800),
    hashtags: normalizeHashtags(parsed.hashtags),
    edicao: {
      brilho: clamp(parsed.edicao?.brilho, -15, 15),
      contraste: clamp(parsed.edicao?.contraste, -10, 25),
      saturacao: clamp(parsed.edicao?.saturacao, -20, 30),
      estilo: cleanText(parsed.edicao?.estilo, 60) || "Sem alterações",
    },
  });
};

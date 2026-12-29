import React, { useState, useRef, useEffect, useCallback } from "react";
import { LANGS } from "./lib/translations.js";
import {
  Upload, Loader2, Check, CheckCheck, X as XIcon, RefreshCw, Settings, Sparkles, Clock,
  AlertTriangle, Image as ImageIcon, Video as VideoIcon, Trash2, Instagram, Link2, Music,
} from "lucide-react";
import ConnectAccounts from "./ConnectAccounts.jsx";
import { MUSIC_STYLES, assetSeconds } from "./lib/music.js";
import { ESTRUTURAS } from "./lib/captionPresets.js";
import {
  PROFILE_PRESETS, loadItems, saveItems, makeId, formatSlot, callApi,
  uploadToCloudinary, finalUrl, analysisUrl, waitForAsset,
} from "./lib/autopilot.js";
import { ensureBase, SLIDE_TRANSITIONS } from "./lib/slideshow.js";

/* Modo Automático: o utilizador só carrega fotos e vídeos.
   A IA analisa, escolhe a edição e escreve a legenda; depois de aprovado (ou logo, se o
   interruptor estiver ligado) o post entra na fila e a própria app publica-o no Instagram
   e no Facebook à hora marcada. */

const C = {
  panel: "#17111D", raised: "#241827", red: "#FF3B5C", amber: "#FFB21A",
  steel: "#A99CAD", text: "#FFF8F5", line: "rgba(255,255,255,0.08)", green: "#4CC38A",
};
const CAPTION_LANGS = LANGS;
const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MAX_PARALLEL = 2;
const META_MESSAGES = {
  ok: "Facebook ligado com sucesso.",
  cancelado: "Cancelaste a ligação ao Facebook.",
  sessao: "A ligação expirou. Tenta outra vez.",
  "sem-pagina": "Não encontrei nenhuma página de Facebook na tua conta. Cria uma página de Facebook e tenta outra vez.",
  erro: "Não foi possível ligar o Facebook. Tenta outra vez.",
};
const INSTAGRAM_MESSAGES = {
  ok: "Instagram ligado com sucesso.",
  cancelado: "Cancelaste a ligação ao Instagram.",
  sessao: "A ligação expirou. Tenta outra vez.",
  "sem-permissao": "O Instagram não deu permissão para publicar. Volta a ligar e aceita tudo.",
  erro: "Não foi possível ligar o Instagram. Confirma que é uma conta profissional (Business ou Creator) e tenta outra vez.",
};
const TIKTOK_MESSAGES = {
  ok: "TikTok ligado com sucesso.",
  cancelado: "Cancelaste a ligação ao TikTok.",
  sessao: "A ligação expirou. Tenta outra vez.",
  "sem-permissao": "O TikTok não deu permissão para publicar vídeos. Volta a ligar e aceita tudo.",
  erro: "Não foi possível ligar o TikTok. Tenta outra vez.",
};
const NETWORKS = [
  { id: "instagram", label: "Instagram", note: "Fotos e vídeos (Reels). Precisa de conta profissional ligada a uma página de Facebook." },
  { id: "facebook", label: "Facebook", note: "Fotos e vídeos na tua página." },
  { id: "tiktok", label: "TikTok", note: "Só vídeos. Até o TikTok aprovar a app, os vídeos ficam privados (só tu os vês)." },
];
// Há pelo menos uma rede ligada, sem erro e com o interruptor ligado?
const usableNetworks = (acc) => NETWORKS.filter((n) => {
  const c = acc.connections[n.id];
  return c.connected && !c.needsReconnect && acc.profile.networks[n.id];
});

const inputStyle = {
  width: "100%", background: "#09070B", border: "1px solid rgba(255,255,255,0.14)",
  borderRadius: 8, padding: "10px 12px", color: C.text, fontSize: 14,
  fontFamily: "'IBM Plex Sans', sans-serif", marginTop: 6, boxSizing: "border-box",
};
const labelStyle = { fontSize: 12, textTransform: "uppercase", color: C.steel, display: "block", marginTop: 14 };
const ghostBtn = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8,
  background: "transparent", border: "1px solid rgba(255,255,255,0.14)", color: C.text,
  cursor: "pointer", fontSize: 13,
};
const primaryBtn = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 18px", borderRadius: 8,
  background: "linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%)", border: "none", color: "#09070B", cursor: "pointer", fontSize: 13,
  fontWeight: 600, textTransform: "uppercase",
};

const STATUS_LABEL = {
  uploading: "A enviar o ficheiro",
  analyzing: "A analisar com IA",
  editing: "A aplicar a edição",
  sending: "A pôr na fila",
};
const BUSY = Object.keys(STATUS_LABEL);

export default function AutoMode({ user, view = "painel", onNavigate = () => {}, hidden = false }) {
  const [account, setAccount] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [items, setItems] = useState(() => loadItems(user.id));
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState("");

  const inputRef = useRef(null);
  const montageRef = useRef(null);
  const fotoRef = useRef(null);
  const carrosselRef = useRef(null);
  const reelRef = useRef(null);
  const [choice, setChoice] = useState(null); // ficheiros à espera de "juntar ou separar"
  const [montageTarget, setMontageTarget] = useState(30);
  const accountRef = useRef(null);
  const pendingRef = useRef([]);
  const runningRef = useRef(0);
  const sendingRef = useRef(new Set());

  useEffect(() => { accountRef.current = account; }, [account]);
  useEffect(() => { saveItems(user.id, items); }, [items, user.id]);

  /* ---------- dados do servidor ---------- */

  const refresh = useCallback(async () => {
    try {
      const [acc, queue] = await Promise.all([callApi("/api/profile", null, "GET"), callApi("/api/queue", null, "GET")]);
      setAccount(acc);
      setPosts(queue.posts || []);
      setLoadError("");
      return acc;
    } catch (err) {
      setLoadError(err.message);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh().then((acc) => {
      if (acc && !usableNetworks(acc).length) onNavigate("redes");
      else if (acc && !acc.profile.business.nome) onNavigate("definicoes");
    });
    const timer = setInterval(() => {
      callApi("/api/queue", null, "GET").then((q) => setPosts(q.posts || [])).catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Regresso da página de autorização da Meta (?meta=ok, ?meta=erro, ...).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const meta = params.get("meta");
    const tiktok = params.get("tiktok");
    const instagram = params.get("instagram");
    if (!meta && !tiktok && !instagram) return;
    const result = meta ? (META_MESSAGES[meta] || META_MESSAGES.erro)
      : instagram ? (INSTAGRAM_MESSAGES[instagram] || INSTAGRAM_MESSAGES.erro)
      : (TIKTOK_MESSAGES[tiktok] || TIKTOK_MESSAGES.erro);
    setNotice(result);
    onNavigate((meta || tiktok || instagram) !== "ok" ? "redes" : "painel");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const patch = useCallback((id, fields) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...fields } : i)));
  }, []);

  /* ---------- pipeline de um ficheiro ---------- */

  // Passo 2 e 3: a IA vê a imagem, sugere a edição e a legenda; depois geramos o ficheiro final.
  const analyzeAndEdit = useCallback(async (id, asset, templateId, music, assets) => {
    patch(id, { status: "analyzing", error: "" });
    const preview = analysisUrl(asset);
    await waitForAsset(preview, "image", { timeoutMs: 60000, intervalMs: 2000 });
    const result = await callApi("/api/analyze", {
      imageUrl: preview, mediaType: asset.resourceType === "video" ? "video" : "image",
      ...(templateId ? { templateId } : {}),
    });

    patch(id, { status: "editing" });
    const url = finalUrl(asset, result.edicao, music);
    // Carrossel: gera e espera cada foto final.
    const carousel = assets?.length > 1 ? assets : null;
    const finalUrls = carousel ? carousel.map((a) => finalUrl(a, result.edicao)) : null;
    try {
      if (finalUrls) await Promise.all(finalUrls.map((u) => waitForAsset(u, "image")));
      else await waitForAsset(url, asset.resourceType);
    } catch (err) {
      if (asset.segments?.length && /\(40\d\)/.test(err.message)) {
        try {
          const d = await callApi("/api/compose", { probe: url });
          throw new Error(`${err.message} Cloudinary: ${d.status} ${d.reason || "sem detalhe"}`);
        } catch (e2) { throw e2; }
      }
      throw err;
    }

    const fields = {
      status: "ready", finalUrl: url, legenda: result.legenda, hashtags: result.hashtags,
      nicho: result.nicho, edicao: result.edicao, asset,
      ...(finalUrls ? { assets: carousel, finalUrls, finalUrl: finalUrls[0] } : {}),
    };
    patch(id, fields);
    refresh();
    return fields;
  }, [patch, refresh]);

  // Junta (ou retira) a banda sonora: gera outra vez o endereço do vídeo final com a música.
  const applyMusic = useCallback(async (item, music) => {
    patch(item.id, { status: "editing", error: "" });
    let lastUrl = "";
    let lastErr;
    let order = music ? [0, 1, 2] : [0];
    for (const variant of order) {
      try {
        const url = finalUrl(item.asset, item.edicao, music, variant);
        lastUrl = url;
        await waitForAsset(url, "video");
        patch(item.id, { status: "ready", finalUrl: url, music, musicInfo: ""});
        return;
      } catch (err) {
        lastErr = err;
      }
    }
    // Todas as formas falharam: pede ao servidor o motivo exato do Cloudinary.
    let reason = "";
    try {
      const d = await callApi("/api/compose", { probe: lastUrl });
      reason = ` Cloudinary: ${d.status} ${d.reason || "sem detalhe"}`;
    } catch { /* sem detalhe */ }
    patch(item.id, { status: "ready", error: `Não foi possível juntar a música ao vídeo.${reason} ${lastErr?.message || ""}`.trim() });
  }, [patch]);

  // Carrossel -> Reel com as fotos em slideshow (transições + música).
  const toReel = useCallback(async (item, cfg) => {
    patch(item.id, { status: "editing", error: "" });
    try {
      const base = await ensureBase();
      const asset = {
        cloudName: base.cloudName, resourceType: "video", publicId: base.publicId,
        slides: item.assets.map((a) => a.publicId), sec: cfg.sec, transition: cfg.transition,
      };
      const url = finalUrl(asset, null);
      await waitForAsset(url, "video");
      await new Promise((r) => setTimeout(r, 20000));
      await waitForAsset(url, "video");
      patch(item.id, {
        status: "ready", kind: "Vídeo", asset, finalUrl: url, finalUrls: undefined, assets: undefined,
        name: item.name.replace("Carrossel", "Reel"),
      });
    } catch (err) {
      patch(item.id, { status: "ready", error: `Não foi possível criar o Reel com as fotos. ${err.message}` });
    }
  }, [patch]);

  // Impede que o mesmo post seja enviado duas vezes (duplo toque, "Aprovar todos" + auto-aprovação).
  const approve = useCallback(async (item) => {
    if (sendingRef.current.has(item.id)) return;
    sendingRef.current.add(item.id);
    patch(item.id, { status: "sending", error: "" });
    try {
      await callApi("/api/enqueue", {
        nicho: item.nicho, tipo: item.kind, url: item.finalUrl,
        ...(item.kind === "Carrossel" ? { urls: item.finalUrls } : {}),
        ...(item.templateId ? { templateId: item.templateId } : {}),
        legenda: item.legenda, hashtags: item.hashtags,
        ...(item.scheduleAt ? { publishAt: new Date(item.scheduleAt).toISOString() } : {}),
      });
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      refresh();
    } catch (err) {
      patch(item.id, { status: "ready", error: err.message });
    } finally {
      sendingRef.current.delete(item.id);
    }
  }, [patch, refresh]);

  // Analisa e edita; se o interruptor "sem aprovação" estiver ligado, segue logo para a fila.
  const finish = useCallback(async (item, asset) => {
    const fields = await analyzeAndEdit(item.id, asset, undefined, undefined, item.assets);
    if (accountRef.current?.profile.autoApprove) await approve({ ...item, ...fields });
  }, [analyzeAndEdit, approve]);

  const runFile = useCallback(async (item) => {
    try {
      patch(item.id, { status: "uploading", progress: 0 });
      const asset = await uploadToCloudinary(item.file, (p) => patch(item.id, { progress: p }));
      patch(item.id, { asset });
      await finish(item, asset);
    } catch (err) {
      patch(item.id, { status: "error", error: err.message });
    }
  }, [finish, patch]);

  const pump = useCallback(() => {
    while (runningRef.current < MAX_PARALLEL && pendingRef.current.length) {
      const next = pendingRef.current.shift();
      runningRef.current += 1;
      Promise.resolve(next()).finally(() => {
        runningRef.current -= 1;
        pump();
      });
    }
  }, []);

  const enqueueTask = useCallback((task) => {
    pendingRef.current.push(task);
    pump();
  }, [pump]);

  const addFiles = (fileList) => {
    const acc = accountRef.current;
    if (!acc) {
      setNotice("Ainda a carregar a tua conta. Tenta daqui a um instante.");
      return;
    }
    if (!acc.profile.business.nome) {
      onNavigate("definicoes");
      setNotice("Antes de começar, preenche o perfil do teu negócio.");
      return;
    }
    if (!usableNetworks(acc).length) {
      onNavigate("redes");
      setNotice("Antes de começar, liga pelo menos uma rede (Instagram, Facebook ou TikTok) e deixa-a ativa.");
      return;
    }
    setNotice("");
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (!files.length) {
      setNotice("Escolhe fotografias ou vídeos.");
      return;
    }
    const created = files.map((file) => ({
      id: makeId(), file, name: file.name, kind: file.type.startsWith("video/") ? "Vídeo" : "Foto",
      localUrl: URL.createObjectURL(file), status: "uploading", progress: 0,
    }));
    setItems((prev) => [...created, ...prev]);
    created.forEach((item) => enqueueTask(() => runFile(item)));
  };

  /* ---------- montagem: vários vídeos → um só Reel escolhido pela IA ---------- */

  const runMontage = useCallback(async (item, files, target) => {
    try {
      const assets = [];
      for (let i = 0; i < files.length; i++) {
        assets.push(await uploadToCloudinary(files[i], (p) => patch(item.id, { progress: (i + p) / files.length })));
      }
      patch(item.id, { status: "analyzing" });
      const plan = await callApi("/api/compose", {
        target, videos: assets.map((a) => ({ publicId: a.publicId, duration: a.duration })),
      });
      const asset = { cloudName: plan.cloudName, resourceType: "video", publicId: plan.segments[0].publicId, segments: plan.segments };
      patch(item.id, { asset });
      await finish(item, asset);
    } catch (err) {
      patch(item.id, { status: "error", error: err.message });
    }
  }, [finish, patch]);

  // Carrossel: várias fotos num só post.
  const runCarousel = useCallback(async (item, files) => {
    try {
      const assets = [];
      for (let i = 0; i < files.length; i++) {
        assets.push(await uploadToCloudinary(files[i], (p) => patch(item.id, { progress: (i + p) / files.length })));
      }
      patch(item.id, { asset: assets[0], assets });
      await finish({ ...item, assets }, assets[0]);
    } catch (err) {
      patch(item.id, { status: "error", error: err.message });
    }
  }, [finish, patch]);

  const addCarousel = (files) => {
    const acc = accountRef.current;
    if (!acc) return setNotice("Ainda a carregar a tua conta. Tenta daqui a um instante.");
    if (!acc.profile.business.nome) { onNavigate("definicoes"); return setNotice("Antes de começar, preenche o perfil do teu negócio."); }
    if (!usableNetworks(acc).length) {
      onNavigate("redes");
      return setNotice("Antes de começar, liga pelo menos uma rede (Instagram, Facebook ou TikTok) e deixa-a ativa.");
    }
    const photos = files.filter((f) => f.type.startsWith("image/")).slice(0, 10);
    if (photos.length < 2) return setNotice("Escolhe pelo menos 2 fotos para o carrossel.");
    setNotice("");
    const item = {
      id: makeId(), name: `Carrossel (${photos.length} fotos)`, kind: "Carrossel",
      localUrl: URL.createObjectURL(photos[0]), status: "uploading", progress: 0,
    };
    setItems((prev) => [item, ...prev]);
    enqueueTask(() => runCarousel(item, photos));
  };

  // Com 2 ou mais vídeos (ou fotos) pergunta-se se é para juntar ou publicar separados.
  const handleChosen = (fileList) => {
    const files = Array.from(fileList || []);
    const nVideos = files.filter((f) => f.type.startsWith("video/")).length;
    const nPhotos = files.filter((f) => f.type.startsWith("image/")).length;
    if (nVideos >= 2 || nPhotos >= 2) setChoice(files);
    else addFiles(files);
  };

  const addMontage = (fileList) => {
    const acc = accountRef.current;
    if (!acc) return setNotice("Ainda a carregar a tua conta. Tenta daqui a um instante.");
    if (!acc.profile.business.nome) { onNavigate("definicoes"); return setNotice("Antes de começar, preenche o perfil do teu negócio."); }
    if (!usableNetworks(acc).length) {
      onNavigate("redes");
      return setNotice("Antes de começar, liga pelo menos uma rede (Instagram, Facebook ou TikTok) e deixa-a ativa.");
    }
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("video/")).slice(0, 8);
    if (files.length < 1) return setNotice("Escolhe pelo menos 1 vídeo para a montagem.");
    setNotice("");
    const item = {
      id: makeId(), name: `Montagem (${files.length} vídeos)`, kind: "Vídeo",
      localUrl: URL.createObjectURL(files[0]), status: "uploading", progress: 0,
    };
    setItems((prev) => [item, ...prev]);
    enqueueTask(() => runMontage(item, files, montageTarget));
  };

  const retry = (item) => {
    if (item.asset) enqueueTask(() => finish(item, item.asset).catch((e) => patch(item.id, { status: "error", error: e.message })));
    else if (item.file) enqueueTask(() => runFile(item));
  };

  const newCaption = (item, templateId) => {
    if (!item.asset) return;
    enqueueTask(() => analyzeAndEdit(item.id, item.asset, templateId || item.templateId, item.music, item.assets).catch((e) => patch(item.id, { status: "ready", error: e.message })));
  };

  const [openPost, setOpenPost] = useState(null);
  const [startEdit, setStartEdit] = useState(false);
  const showPost = (p, edit = false) => { setStartEdit(edit); setOpenPost(p); };
  const savePost = async (post, edit) => {
    await callApi("/api/queue", { id: post.id, edit });
    setOpenPost(null);
    refresh();
  };

  const cancelPost = async (post) => {
    try {
      await callApi("/api/queue", { id: post.id });
      refresh();
    } catch (err) {
      setNotice(err.message);
    }
  };

  const remove = (id) => setItems((prev) => prev.filter((i) => i.id !== id));

  const renderCards = () => (
    items.map((item) => (
      <ItemCard
        key={item.id} item={item}
        onChange={(fields) => patch(item.id, fields)}
        onApprove={() => approve(item)} onRemove={() => remove(item.id)}
        onRetry={() => retry(item)} onNewCaption={(tid) => newCaption(item, typeof tid === "string" ? tid : undefined)}
        onApplyMusic={(music) => applyMusic(item, music)} onToReel={(cfg) => toReel(item, cfg)}
        templates={account?.profile?.business?.templates || []}
        activeTemplate={account?.profile?.business?.activeTemplate}
      />
    ))
  );

  const ready = items.filter((i) => i.status === "ready");
  const upcoming = posts.filter((p) => p.status === "queued" || p.status === "processing");
  const history = posts.filter((p) => p.status === "published" || p.status === "failed");

  /* ---------- interface ---------- */

  const wrap = { maxWidth: 1120, margin: "0 auto", padding: "32px clamp(16px, 3vw, 36px) 40px", display: hidden ? "none" : "block" };
  const title = (t, sub) => (
    <div style={{ marginBottom: 22 }}>
      <h1 className="osw" style={{ fontSize: 28, textTransform: "uppercase", margin: 0 }}>{t}</h1>
      {sub && <p style={{ color: C.steel, fontSize: 14, margin: "6px 0 0", maxWidth: 560 }}>{sub}</p>}
    </div>
  );
  const banner = (
    <>
      {loadError && (
        <div style={{ marginBottom: 16, color: "#FF8A65", fontSize: 13, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <AlertTriangle size={15} /> {loadError}
          <button type="button" style={ghostBtn} onClick={refresh}><RefreshCw size={13} /> Tentar outra vez</button>
        </div>
      )}
      {choice && (() => {
        const nVideos = choice.filter((f) => f.type.startsWith("video/")).length;
        const nPhotos = choice.filter((f) => f.type.startsWith("image/")).length;
        const done = (fn) => () => { const f = choice; setChoice(null); fn(f); };
        return (
          <div style={{ marginBottom: 16, padding: "16px 18px", borderRadius: 16, background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="osw" style={{ fontSize: 15, textTransform: "uppercase" }}>
              Escolheste {[nPhotos ? `${nPhotos} fotos` : "", nVideos ? `${nVideos} vídeos` : ""].filter(Boolean).join(" e ")}
            </div>
            <div style={{ color: C.steel, fontSize: 13, marginTop: 4 }}>
              {nPhotos >= 2 && nVideos < 2 ? "Queres juntá-las num só carrossel ou publicar cada uma separada?"
                : nVideos >= 2 && nPhotos < 2 ? "Queres juntá-los num só Reel (a IA escolhe os melhores excertos) ou publicar cada um separado?"
                : "Queres juntar as fotos num carrossel, os vídeos num Reel, ou publicar tudo separado?"}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
              {nPhotos >= 2 && (
                <button type="button" style={primaryBtn} onClick={done((f) => addCarousel(f))}>
                  <Sparkles size={15} /> Juntar num carrossel
                </button>
              )}
              {nVideos >= 2 && (
                <>
                  <select value={montageTarget} onChange={(e) => setMontageTarget(Number(e.target.value))} style={{ ...inputStyle, width: "auto" }} aria-label="Duração">
                    <option value={15}>15 s</option>
                    <option value={30}>30 s</option>
                    <option value={45}>45 s</option>
                    <option value={60}>60 s</option>
                  </select>
                  <button type="button" style={primaryBtn} onClick={done((f) => addMontage(f.filter((x) => x.type.startsWith("video/"))))}>
                    <Sparkles size={15} /> Juntar num só Reel
                  </button>
                </>
              )}
              <button type="button" style={ghostBtn} onClick={done((f) => addFiles(f))}>Publicar separados</button>
              <button type="button" style={ghostBtn} onClick={() => setChoice(null)}>Cancelar</button>
            </div>
            {nPhotos > 10 && <div style={{ color: C.steel, fontSize: 12, marginTop: 8 }}>O carrossel usa as primeiras 10 fotos (limite do Instagram).</div>}
          </div>
        );
      })()}
      {notice && (
        <div style={{ marginBottom: 16, color: C.amber, fontSize: 13, display: "flex", gap: 8, alignItems: "center", background: "rgba(255,178,26,0.08)", border: "1px solid rgba(255,178,26,0.25)", borderRadius: 12, padding: "10px 14px" }}>
          <AlertTriangle size={15} /> {notice}
        </div>
      )}
    </>
  );

  return (
    <div className="nuar-auto" style={wrap}>
      {banner}
      {openPost && <PostModal post={openPost} startEdit={startEdit} onClose={() => setOpenPost(null)} onSave={(edit) => savePost(openPost, edit)} />}

      {view === "painel" && (
        <Dashboard account={account} posts={posts} ready={ready} busy={items.filter((i) => BUSY.includes(i.status))} onNavigate={onNavigate} />
      )}

      {view === "publicar" && (
        <>
          {title("Nova publicação", "Carrega fotografias e vídeos. A IA edita, escreve a legenda e a app publica nas tuas redes.")}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); handleChosen(e.dataTransfer.files); }}
            onClick={() => { setNotice(""); inputRef.current?.click(); }}
            style={{
              padding: "44px 20px", textAlign: "center", cursor: "pointer", borderRadius: 20,
              border: `2px dashed ${dragOver ? C.red : "rgba(255,255,255,0.16)"}`,
              background: dragOver ? "rgba(255,59,92,0.07)" : C.panel,
            }}
          >
            <div style={{ width: 56, height: 56, borderRadius: 16, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "center", background: GRADIENT }}>
              <Upload size={26} color="#160910" />
            </div>
            <div className="osw" style={{ fontSize: 18, textTransform: "uppercase", marginTop: 14 }}>Carregar fotos e vídeos</div>
            <div style={{ color: C.steel, fontSize: 13, marginTop: 4 }}>Toca aqui ou arrasta vários ficheiros de uma vez</div>
            <input
              ref={inputRef} type="file" multiple accept="image/*,video/*" style={{ display: "none" }}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => { handleChosen(e.target.files); e.target.value = ""; }}
            />
          </div>

          <div style={{ marginTop: 14, padding: "16px 18px", borderRadius: 16, background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="osw" style={{ fontSize: 15, textTransform: "uppercase" }}>Criar publicação</div>
            <div style={{ color: C.steel, fontSize: 13, marginTop: 4 }}>Escolhe o tipo e depois os ficheiros.</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginTop: 12 }}>
              <button type="button" style={primaryBtn} onClick={() => { setNotice(""); fotoRef.current?.click(); }}>Foto</button>
              <button type="button" style={primaryBtn} onClick={() => { setNotice(""); carrosselRef.current?.click(); }}>Carrossel</button>
              <button type="button" style={primaryBtn} onClick={() => { setNotice(""); reelRef.current?.click(); }}>Reel</button>
              <button type="button" style={primaryBtn} onClick={() => { setNotice(""); montageRef.current?.click(); }}>Vídeo / montagem</button>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10, color: C.steel, fontSize: 12 }}>
              <span>Foto: cada foto é uma publicação. Carrossel: 2 a 10 fotos num só post. Reel: cada vídeo é um Reel. Vídeo / montagem: a IA junta vários vídeos num só Reel com</span>
              <select value={montageTarget} onChange={(e) => setMontageTarget(Number(e.target.value))} style={{ ...inputStyle, width: "auto", padding: "4px 8px" }} aria-label="Duração">
                <option value={15}>15 s</option>
                <option value={30}>30 s</option>
                <option value={45}>45 s</option>
                <option value={60}>60 s</option>
              </select>
            </div>
            <input ref={fotoRef} type="file" multiple accept="image/*" style={{ display: "none" }} onChange={(e) => { addFiles(Array.from(e.target.files || []).filter((f) => f.type.startsWith("image/"))); e.target.value = ""; }} />
            <input ref={carrosselRef} type="file" multiple accept="image/*" style={{ display: "none" }} onChange={(e) => { addCarousel(Array.from(e.target.files || [])); e.target.value = ""; }} />
            <input ref={reelRef} type="file" multiple accept="video/*" style={{ display: "none" }} onChange={(e) => { addFiles(Array.from(e.target.files || []).filter((f) => f.type.startsWith("video/"))); e.target.value = ""; }} />
            <input ref={montageRef} type="file" multiple accept="video/*" style={{ display: "none" }} onChange={(e) => { addMontage(e.target.files); e.target.value = ""; }} />
          </div>

          {items.length > 0 && (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 26 }}>
                <div style={{ color: C.steel, fontSize: 13 }}>{ready.length} por aprovar</div>
                {ready.length > 1 && (
                  <button type="button" style={primaryBtn} onClick={() => ready.forEach((i) => approve(i))}>
                    <CheckCheck size={15} /> Aprovar todos
                  </button>
                )}
              </div>
              <div style={{ marginTop: 14, display: "grid", gap: 14 }}>
                {renderCards()}
              </div>
            </>
          )}
        </>
      )}

      {view === "rascunhos" && (
        <>
          {title("Rascunhos", "Os teus posts ficam guardados aqui assim que o ficheiro é enviado. Continua onde ficaste.")}
          {!items.length ? (
            <div style={{ color: C.steel, fontSize: 14, textAlign: "center", padding: 40, background: C.panel, borderRadius: 16 }}>
              Não tens rascunhos. <button type="button" style={{ ...ghostBtn, marginLeft: 8 }} onClick={() => onNavigate("publicar")}>Criar publicação</button>
            </div>
          ) : (
            <div style={{ marginTop: 14, display: "grid", gap: 14 }}>{renderCards()}</div>
          )}
        </>
      )}

      {view === "agenda" && (
        <>
          {title("Agenda", "O que vai sair e o que já foi publicado.")}
          {!upcoming.length && !history.length && (
            <div style={{ color: C.steel, fontSize: 14, textAlign: "center", padding: 40, background: C.panel, borderRadius: 16 }}>
              Ainda não há publicações. <button type="button" style={{ ...ghostBtn, marginLeft: 8 }} onClick={() => onNavigate("publicar")}>Criar a primeira</button>
            </div>
          )}
          {upcoming.length > 0 && (
            <>
              <h2 className="osw" style={sectionTitle}>Agendadas · {upcoming.length}</h2>
              <div style={cardGrid}>{upcoming.map((p) => <QueueCard key={p.id} post={p} onOpen={() => showPost(p)} onEdit={() => showPost(p, true)} onCancel={() => cancelPost(p)} />)}</div>
            </>
          )}
          {history.length > 0 && (
            <>
              <h2 className="osw" style={{ ...sectionTitle, marginTop: 30 }}>Publicadas · {history.length}</h2>
              <div style={cardGrid}>{history.map((p) => <QueueCard key={p.id} post={p} onOpen={() => showPost(p)} />)}</div>
            </>
          )}
        </>
      )}

      {view === "redes" && account && (
        <ConnectAccounts embedded account={account} onSaved={(snapshot) => setAccount(snapshot)} onRefresh={refresh} onContinue={() => onNavigate("painel")} />
      )}

      {view === "planos" && (
        <>
          {title("Planos", "Escolhe o plano que serve o teu negócio.")}
          <PlansView current={account?.plan?.label} />
        </>
      )}

      {view === "definicoes" && account && (
        <>
          {title("Templates", "Guarda vários templates e escolhe qual está ativo.")}
          <SettingsPanel
            account={account}
            onSaved={(snapshot) => { setAccount(snapshot); setNotice("Guardado."); }}
            onClose={() => onNavigate("painel")}
          />
        </>
      )}

      {(view === "redes" || view === "definicoes") && !account && !loadError && (
        <div style={{ color: C.steel, fontSize: 14 }}>A carregar…</div>
      )}
    </div>
  );
}

const GRADIENT = "linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%)";
const sectionTitle = { fontSize: 15, textTransform: "uppercase", margin: "0 0 12px", color: C.steel };
const cardGrid = { display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" };

/* ---------- painel com indicadores ---------- */

function Stat({ label, value, sub, accent }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: "18px 20px" }}>
      <div style={{ color: C.steel, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</div>
      <div className="osw" style={{ fontSize: 34, marginTop: 6, color: accent || C.text }}>{value}</div>
      {sub && <div style={{ color: C.steel, fontSize: 12, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function Meter({ label, used, limit }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span style={{ color: C.steel }}>{label}</span><span>{used}/{limit}</span>
      </div>
      <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.08)", marginTop: 6, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: GRADIENT, borderRadius: 99 }} />
      </div>
    </div>
  );
}

function Dashboard({ account, posts, ready, busy, onNavigate }) {
  const queued = posts.filter((p) => p.status === "queued" || p.status === "processing");
  const published = posts.filter((p) => p.status === "published");
  const failed = posts.filter((p) => p.status === "failed");
  const next = [...queued].sort((a, b) => new Date(a.publish_at) - new Date(b.publish_at))[0];
  const done = published.length + failed.length;
  const rate = done ? Math.round((published.length / done) * 100) : null;
  const perNet = NETWORKS.map((n) => ({
    ...n, count: published.filter((p) => p.results?.[n.id]?.state === "done").length,
    on: !!account?.connections?.[n.id]?.connected && !account.connections[n.id].needsReconnect,
  }));
  const nome = account?.profile?.business?.nome;
  const recent = published.slice(0, 3);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 14, flexWrap: "wrap", marginBottom: 22 }}>
        <div>
          <h1 className="osw" style={{ fontSize: 28, textTransform: "uppercase", margin: 0 }}>Painel</h1>
          <p style={{ color: C.steel, fontSize: 14, margin: "6px 0 0" }}>{nome ? `Resumo de ${nome}.` : "Resumo da tua conta."}</p>
        </div>
        <button type="button" style={{ ...primaryBtn, padding: "12px 22px", fontSize: 14, borderRadius: 12 }} onClick={() => onNavigate("publicar")}>
          + Nova publicação
        </button>
      </div>

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        <Stat label="Publicadas" value={published.length} accent={C.green} />
        <Stat label="Agendadas" value={queued.length} accent={C.amber} />
        <Stat label="Por aprovar" value={ready.length} sub={busy.length ? `${busy.length} em processamento` : undefined} accent={ready.length ? C.red : undefined} />
        <Stat label="Sucesso" value={rate === null ? "–" : `${rate}%`} sub={done ? `${published.length} de ${done}` : "sem publicações ainda"} />
      </div>

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", marginTop: 14 }}>
        <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20 }}>
          <h2 className="osw" style={sectionTitle}>Próxima publicação</h2>
          {next ? (
            <div style={{ display: "flex", gap: 14 }}>
              <div style={{ width: 72, height: 90, borderRadius: 12, overflow: "hidden", background: "#09070B", flexShrink: 0 }}>
                {next.tipo === "Vídeo"
                  ? <video src={next.url} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <img src={next.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: C.amber, fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}><Clock size={14} /> Sai {formatSlot(next.publish_at)}</div>
                <div style={{ fontSize: 13, marginTop: 8, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>{next.legenda}</div>
              </div>
            </div>
          ) : (
            <div style={{ color: C.steel, fontSize: 14 }}>Nada agendado. Carrega uma foto ou vídeo para começar.</div>
          )}
          <button type="button" style={{ ...ghostBtn, marginTop: 16 }} onClick={() => onNavigate("agenda")}>Ver agenda</button>
        </div>

        <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20 }}>
          <h2 className="osw" style={sectionTitle}>Desempenho por rede</h2>
          {perNet.map((n) => (
            <div key={n.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.line}`, fontSize: 14 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: n.on ? C.green : "#403244" }} /> {n.label}
              </span>
              <span style={{ color: n.on ? C.text : C.steel }}>{n.on ? `${n.count} publicadas` : "não ligada"}</span>
            </div>
          ))}
          <button type="button" style={{ ...ghostBtn, marginTop: 16 }} onClick={() => onNavigate("redes")}>Gerir redes</button>
        </div>

        {account && (
          <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 20 }}>
            <h2 className="osw" style={sectionTitle}>{account.plan.label}</h2>
            <Meter label="Posts" used={account.plan.used.posts} limit={account.plan.limits.posts} />
            <Meter label="Análises IA" used={account.plan.used.ai} limit={account.plan.limits.ai} />
            <div style={{ color: C.steel, fontSize: 12, marginTop: 14 }}>
              Template ativo: {(account.profile.business.templates || []).find((t) => t.id === account.profile.business.activeTemplate)?.name || nome || "–"}
            </div>
            <button type="button" style={{ ...ghostBtn, marginTop: 12 }} onClick={() => onNavigate("definicoes")}>Templates</button>
          </div>
        )}
      </div>

      {recent.length > 0 && (
        <>
          <h2 className="osw" style={{ ...sectionTitle, marginTop: 28 }}>Últimas publicadas</h2>
          <div style={cardGrid}>{recent.map((p) => <QueueCard key={p.id} post={p} onOpen={() => showPost(p)} />)}</div>
        </>
      )}
    </>
  );
}

/* ---------- pré-visualização e edição de um post da agenda ---------- */

const toLocalInput = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function PostModal({ post, startEdit, onClose, onSave }) {
  const canEdit = post.status === "queued";
  const [edit, setEdit] = useState(canEdit && startEdit);
  const [legenda, setLegenda] = useState(post.legenda || "");
  const [hashtags, setHashtags] = useState(post.hashtags || "");
  const [when, setWhen] = useState(toLocalInput(post.publish_at));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const isVideo = post.tipo === "Vídeo";
  const photos = post.tipo === "Carrossel" && post.urls?.length ? post.urls : [post.url];
  const save = async () => {
    setSaving(true); setErr("");
    try {
      const body = { legenda, hashtags };
      if (when && when !== toLocalInput(post.publish_at)) body.publishAt = new Date(when).toISOString();
      await onSave(body);
    } catch (e) { setErr(e.message); setSaving(false); }
  };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 16, width: "100%", maxWidth: 420, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <span className="osw" style={{ fontSize: 15, textTransform: "uppercase" }}>{edit ? "Editar publicação" : "Pré-visualização"}</span>
          <button type="button" aria-label="Fechar" onClick={onClose} style={{ marginLeft: "auto", background: "none", border: "none", color: C.text, cursor: "pointer" }}><XIcon size={20} /></button>
        </div>
        <div style={{ marginTop: 12, aspectRatio: isVideo ? "9 / 16" : "4 / 5", maxHeight: "60vh", margin: "12px auto 0", background: "#09070B", borderRadius: 12, overflow: "hidden", position: "relative" }}>
          {isVideo
            ? <video src={post.url} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : (
              <div style={{ display: "flex", width: "100%", height: "100%", overflowX: "auto", scrollSnapType: "x mandatory" }}>
                {photos.map((u) => <img key={u} src={u} alt="" style={{ flex: "0 0 100%", width: "100%", height: "100%", objectFit: "cover", scrollSnapAlign: "start" }} />)}
              </div>
            )}
        </div>
        {photos.length > 1 && !isVideo && <div style={{ fontSize: 12, color: C.steel, textAlign: "center", marginTop: 6 }}>Desliza · {photos.length} fotos</div>}
        <div style={{ fontSize: 12, color: C.amber, marginTop: 10 }}>
          {post.status === "queued" ? `Sai ${formatSlot(post.publish_at)}` : post.status === "published" ? "Publicado" : post.status === "failed" ? "Não foi publicado" : "A publicar agora"}
        </div>
        {edit ? (
          <>
            <label style={labelStyle}>Legenda</label>
            <textarea value={legenda} onChange={(e) => setLegenda(e.target.value)} rows={7} style={{ ...inputStyle, boxSizing: "border-box", resize: "vertical" }} />
            <label style={labelStyle}>Hashtags</label>
            <input type="text" value={hashtags} onChange={(e) => setHashtags(e.target.value)} style={{ ...inputStyle, boxSizing: "border-box" }} />
            <label style={labelStyle}>Publicar em</label>
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} style={{ ...inputStyle, boxSizing: "border-box" }} />
            {err && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{err}</div>}
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <button type="button" style={primaryBtn} disabled={saving} onClick={save}>{saving ? "A guardar…" : "Guardar"}</button>
              <button type="button" style={ghostBtn} onClick={() => setEdit(false)}>Voltar</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ whiteSpace: "pre-wrap", fontSize: 14, marginTop: 8, color: C.text }}>{post.legenda}</div>
            {post.hashtags && <div style={{ fontSize: 13, marginTop: 8, color: C.steel, wordBreak: "break-word" }}>{post.hashtags}</div>}
            {canEdit && <button type="button" style={{ ...ghostBtn, marginTop: 14 }} onClick={() => setEdit(true)}><Settings size={14} /> Editar</button>}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- post já na fila / publicado ---------- */

function QueueCard({ post, onCancel, onOpen, onEdit }) {
  const isVideo = post.tipo === "Vídeo";
  const label = {
    queued: `Sai ${formatSlot(post.publish_at)}`,
    processing: "A publicar agora",
    published: `Publicado ${post.published_at ? formatSlot(post.published_at) : ""}`,
    failed: "Não foi publicado",
  }[post.status];
  const color = post.status === "published" ? C.green : post.status === "failed" ? "#FF8A65" : C.amber;
  return (
    <div onClick={onOpen} style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 14, display: "flex", gap: 14, cursor: onOpen ? "pointer" : "default" }}>
      <div style={{ width: 76, height: isVideo ? 112 : 96, background: "#09070B", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
        {isVideo
          ? <video src={post.url} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} />
          : <img src={post.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color, display: "flex", alignItems: "center", gap: 6 }}>
          {post.status === "queued" ? <Clock size={13} /> : post.status === "published" ? <Check size={13} /> : null}
          {label}
        </div>
        <div style={{ fontSize: 13, marginTop: 6, color: C.text, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>
          {post.legenda}
        </div>
        {post.results && Object.keys(post.results).length > 0 && (
          <div style={{ fontSize: 12, marginTop: 6, display: "flex", gap: 10, flexWrap: "wrap" }}>
            {(post.networks || []).map((n) => {
              const st = post.results[n]?.state;
              const mark = st === "done" ? "✓" : st === "failed" ? "✗" : st === "skipped" ? "–" : "…";
              return <span key={n} style={{ color: st === "done" ? C.green : st === "failed" ? "#FF8A65" : C.steel }}>{mark} {NETWORKS.find((x) => x.id === n)?.label}</span>;
            })}
          </div>
        )}
        {post.error && <div style={{ color: "#FF8A65", fontSize: 12, marginTop: 6 }}>{post.error}</div>}
        {onCancel && post.status === "queued" && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button type="button" style={ghostBtn} onClick={(e) => { e.stopPropagation(); onCancel(); }}><Trash2 size={14} /> Cancelar</button>
            {onEdit && <button type="button" style={ghostBtn} onClick={(e) => { e.stopPropagation(); onEdit(); }}><Settings size={14} /> Editar</button>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- banda sonora ---------- */

function MusicPicker({ item, onApply }) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState("");
  const [search, setSearch] = useState("");
  const [check, setCheck] = useState({ busy: false, text: "" });
  // Descodifica o vídeo final e a música no próprio telemóvel e diz o que cada um tem.
  const runCheck = async () => {
    setCheck({ busy: true, text: "" });
    const stats = async (url) => {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`erro ${res.status}`);
      const buf = await res.arrayBuffer();
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const a = await ctx.decodeAudioData(buf);
      const ch = a.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < ch.length; i += 7) sum += ch[i] * ch[i];
      ctx.close?.();
      return { dur: a.duration, level: Math.round(Math.sqrt(sum / (ch.length / 7)) * 100) };
    };
    const out = [];
    try {
      const v = await stats(item.finalUrl);
      out.push(`Vídeo: tem áudio, ${v.dur.toFixed(0)} s, volume médio ${v.level}%.`);
    } catch (e) {
      out.push(`Vídeo: sem áudio ou não consegui ler (${String(e.message || e).slice(0, 60)}).`);
    }
    try {
      if (!item.music) throw new Error("nenhuma música aplicada a este vídeo");
      const m = await stats(`https://res.cloudinary.com/${item.asset.cloudName}/video/upload/${item.music.publicId}.mp3`);
      out.push(`Música: ${m.dur.toFixed(0)} s, volume médio ${m.level}%.`);
    } catch (e) {
      out.push(`Música: não consegui ler (${String(e.message || e).slice(0, 60)}).`);
    }
    setCheck({ busy: false, text: out.join(" ") });
  };
  const [volume, setVolume] = useState(item.music?.volume ?? 70);
  const [keepOriginal, setKeepOriginal] = useState(item.music?.keepOriginal ?? false);
  const [state, setState] = useState({ loading: false, configured: null, tracks: [], error: "" });
  const [playing, setPlaying] = useState("");
  const [mode, setMode] = useState("library"); // library | ai
  const [prompt, setPrompt] = useState("");
  const [gen, setGen] = useState({ loading: false, configured: null, tracks: [], error: "" });
  const [mine, setMine] = useState({ busy: false, progress: 0, error: "" });
  const fileRef = useRef(null);
  const dirRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    if (!open || mode !== "library") return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    callApi("/api/music", { style, q: search })
      .then((d) => alive && setState({ loading: false, configured: d.configured, tracks: d.tracks || [], error: "" }))
      .catch((e) => alive && setState({ loading: false, configured: null, tracks: [], error: e.message }));
    return () => { alive = false; };
  }, [open, style, search, mode]);

  useEffect(() => () => audioRef.current?.pause(), []);

  // Música do próprio utilizador: vai para a pasta dele no Cloudinary e entra no vídeo.
  const uploadMine = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|aac|wav|ogg)$/i.test(file.name)) {
      setMine({ busy: false, progress: 0, error: "Escolhe um ficheiro de áudio (mp3, m4a, wav…)." });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setMine({ busy: false, progress: 0, error: "O ficheiro é grande demais (máximo 25 MB)." });
      return;
    }
    setMine({ busy: true, progress: 0, error: "" });
    try {
      // Copia o ficheiro para a memória já: nalguns telemóveis o ficheiro da galeria deixa de poder
      // ser lido depois de o seletor fechar.
      let local;
      try {
        const data = await file.arrayBuffer();
        local = new File([data], file.name || "musica.mp3", { type: file.type || "audio/mpeg" });
      } catch {
        throw new Error("Não consegui ler o ficheiro da galeria. Tenta o botão \"Carregar música de um diretório\".");
      }
      const up = await uploadToCloudinary(local, (p) => setMine((m) => ({ ...m, progress: p })));
      setMine({ busy: false, progress: 0, error: "" });
      onApply({ publicId: up.publicId, title: file.name.replace(/\.[^.]+$/, "").slice(0, 40), volume, keepOriginal });
      setOpen(false);
    } catch (e) {
      setMine({ busy: false, progress: 0, error: e.message });
    }
  };

  // Música criada por IA no estilo escolhido, com a duração do vídeo.
  const generate = async () => {
    setGen((g) => ({ ...g, loading: true, error: "" }));
    try {
      const d = await callApi("/api/music", {
        action: "generate", style, prompt, seconds: Math.ceil(assetSeconds(item.asset)),
      });
      setGen({ loading: false, configured: d.configured, tracks: d.tracks || [], error: "" });
    } catch (e) {
      setGen({ loading: false, configured: null, tracks: [], error: e.message });
    }
  };

  const preview = (t) => {
    audioRef.current?.pause();
    if (playing === t.id) { setPlaying(""); return; }
    audioRef.current = new Audio(t.previewUrl);
    audioRef.current.play().catch(() => {});
    audioRef.current.onended = () => setPlaying("");
    setPlaying(t.id);
  };
  const [importing, setImporting] = useState("");
  const choose = async (t) => {
    audioRef.current?.pause();
    setPlaying("");
    let publicId = t.publicId;
    if (!publicId && t.sourceUrl) {
      // Música da biblioteca: copia-se para a pasta do utilizador no Cloudinary.
      setImporting(t.id);
      setMine((m) => ({ ...m, error: "" }));
      try {
        publicId = (await callApi("/api/music", { action: "import", url: t.sourceUrl })).publicId;
      } catch (e) {
        setState((st) => ({ ...st, error: e.message }));
        setImporting("");
        return;
      }
      setImporting("");
    }
    onApply({ publicId, title: t.title, volume, keepOriginal });
    setOpen(false);
  };
  const cur = mode === "ai" ? gen : mode === "mine" ? { loading: false, configured: true, tracks: [], error: "" } : state;
  const chip = (active) => ({
    padding: "6px 12px", borderRadius: 999, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
    border: `1px solid ${active ? C.red : C.line}`, background: active ? "rgba(255,59,92,0.15)" : C.raised, color: C.text,
  });

  return (
    <div style={{ marginTop: 14, minWidth: 0, maxWidth: "100%" }}>
      <label style={labelStyle}>Música</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ ...chip(open), maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>
          <Music size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          {item.music?.title || "Escolher música"}
        </button>
        {item.music && (
          <button type="button" onClick={() => onApply(null)} style={chip(false)}>Sem música</button>
        )}
      </div>
      {item.finalUrl && item.kind === "Vídeo" && (
        <div style={{ marginTop: 8 }}>
          <button type="button" disabled={check.busy} onClick={runCheck} style={chip(false)}>
            {check.busy ? "A verificar…" : "Verificar o áudio do vídeo"}
          </button>
          <div style={{ color: C.steel, fontSize: 11, marginTop: 6 }}>Versão da app: 22 dez, 15:30</div>
          {check.text && <div style={{ color: C.steel, fontSize: 12, marginTop: 6, wordBreak: "break-word" }}>{check.text}</div>}
        </div>
      )}
      {item.music && item.musicInfo && <div style={{ color: C.steel, fontSize: 11, marginTop: 6, wordBreak: "break-word" }}>{item.musicInfo}</div>}

      {open && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}
        >
        <div style={{ background: C.raised, border: `1px solid ${C.line}`, borderRadius: "16px 16px 0 0", padding: 14, width: "100%", maxWidth: 560, maxHeight: "85vh", overflowY: "auto", boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <strong style={{ fontSize: 16 }}>Escolher música</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" style={{ background: "none", border: "none", color: C.text, cursor: "pointer", padding: 6 }}>
              <XIcon size={20} />
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <button type="button" onClick={() => setMode("library")} style={{ ...chip(mode === "library"), flex: 1 }}>Biblioteca</button>
            <button type="button" onClick={() => setMode("ai")} style={{ ...chip(mode === "ai"), flex: 1 }}>
              <Sparkles size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />Criar com IA
            </button>
            <button type="button" onClick={() => setMode("mine")} style={{ ...chip(mode === "mine"), flex: 1 }}>A minha</button>
          </div>
          {mode === "mine" ? (
            <div>
              <input
                ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" hidden
                onChange={(e) => { uploadMine(e.target.files?.[0]); e.target.value = ""; }}
              />
              <button
                type="button" onClick={() => fileRef.current?.click()} disabled={mine.busy} className="osw"
                style={{ ...chip(false), borderColor: C.red, width: "100%", padding: "12px" }}
              >
                {mine.busy ? `A enviar… ${Math.round(mine.progress * 100)}%` : "Escolher música da galeria"}
              </button>
              <input
                ref={dirRef} type="file" accept=".mp3,.m4a,.aac,.wav,.ogg,.flac" hidden
                onChange={(e) => { uploadMine(e.target.files?.[0]); e.target.value = ""; }}
              />
              <button
                type="button" onClick={() => dirRef.current?.click()} disabled={mine.busy} className="osw"
                style={{ ...chip(false), borderColor: C.red, width: "100%", padding: "12px", marginTop: 8 }}
              >
                Carregar música de um diretório
              </button>
              <div style={{ color: C.steel, fontSize: 12, marginTop: 8 }}>
                Mp3, m4a ou wav, até 25 MB. Usa só música de que tenhas os direitos: as redes podem silenciar ou bloquear vídeos com música protegida.
              </div>
              {mine.error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 8 }}>{mine.error}</div>}
            </div>
          ) : mode === "library" ? (
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar música" style={{ ...inputStyle, boxSizing: "border-box" }}
            />
          ) : (
            <input
              type="text" value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder="Descreve a música (opcional): ex. batida suave, oficina, motas"
              style={{ ...inputStyle, boxSizing: "border-box" }}
            />
          )}
          <div style={{ display: mode === "mine" ? "none" : "flex", gap: 6, overflowX: "auto", padding: "10px 0" }}>
            <button type="button" onClick={() => setStyle("")} style={chip(!style)}>Todas</button>
            {MUSIC_STYLES.map((s) => (
              <button key={s} type="button" onClick={() => setStyle(s)} style={chip(style === s)}>{s}</button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <label style={{ fontSize: 13, color: C.steel, display: "flex", alignItems: "center", gap: 8 }}>
              Volume
              <input type="range" min="10" max="100" value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
            </label>
            <label style={{ fontSize: 13, color: C.steel, display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} />
              Manter o som original
            </label>
          </div>

          {mode === "ai" && (
            <button
              type="button" onClick={generate} disabled={gen.loading} className="osw"
              style={{ ...chip(false), borderColor: C.red, width: "100%", marginBottom: 10, padding: "10px 12px" }}
            >
              {gen.loading ? "A criar música…" : gen.tracks.length ? "Criar outra" : `Criar música${style ? ` ${style.toLowerCase()}` : ""}`}
            </button>
          )}
          {mode !== "mine" && cur.loading && <div style={{ color: C.steel, fontSize: 13 }}><Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> A carregar…</div>}
          {mode !== "mine" && cur.error && <div style={{ color: "#FF8A65", fontSize: 13 }}>{cur.error}</div>}
          {mode !== "mine" && !cur.loading && cur.configured === false && (
            <div style={{ color: C.steel, fontSize: 13 }}>
              {mode === "ai" ? "A criação de música com IA fica disponível em breve." : "A biblioteca não está disponível neste momento."}
            </div>
          )}
          {mode === "library" && !cur.loading && cur.configured && cur.tracks.length === 0 && (
            <div style={{ color: C.steel, fontSize: 13 }}>Não há músicas para esta pesquisa.</div>
          )}
          <div style={{ display: "grid", gap: 8 }}>
            {cur.tracks.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, background: C.panel, borderRadius: 10, padding: "8px 10px" }}>
                <button type="button" onClick={() => preview(t)} style={chip(playing === t.id)}>{playing === t.id ? "Parar" : "Ouvir"}</button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</div>
                  <div style={{ fontSize: 12, color: C.steel }}>{[t.style, t.creator, t.bpm ? `${t.bpm} BPM` : ""].filter(Boolean).join(" · ")}</div>
                </div>
                <button type="button" disabled={Boolean(importing)} onClick={() => choose(t)} style={{ ...chip(false), borderColor: C.red }}>{importing === t.id ? "A importar…" : "Importar"}</button>
              </div>
            ))}
          </div>
        </div>
        </div>
      )}
    </div>
  );
}

function ReelFromPhotos({ onCreate }) {
  const [sec, setSec] = useState(3);
  const [transition, setTransition] = useState("fade");
  return (
    <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: C.raised }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>Queres um Reel com música?</div>
      <div style={{ fontSize: 12, color: C.steel, marginTop: 2 }}>Transforma estas fotos num vídeo com transições e depois escolhes a música.</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <select value={sec} onChange={(e) => setSec(Number(e.target.value))} style={{ ...inputStyle, width: "auto", padding: "4px 8px" }} aria-label="Segundos por foto">
          <option value={2}>2 s por foto</option><option value={3}>3 s por foto</option><option value={4}>4 s por foto</option>
        </select>
        <select value={transition} onChange={(e) => setTransition(e.target.value)} style={{ ...inputStyle, width: "auto", padding: "4px 8px" }} aria-label="Transição">
          {SLIDE_TRANSITIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <button type="button" style={primaryBtn} onClick={() => onCreate({ sec, transition })}>Criar Reel com as fotos</button>
      </div>
    </div>
  );
}

/* ---------- cartão de cada post em preparação ---------- */

function ItemCard({ item, onChange, onApprove, onRemove, onRetry, onNewCaption, onApplyMusic, onToReel, templates = [], activeTemplate }) {
  const busy = BUSY.includes(item.status);
  const isVideo = item.kind === "Vídeo";
  const media = item.finalUrl || item.localUrl;
  const statusColor = item.status === "error" ? "#FF8A65" : item.status === "ready" ? C.amber : C.steel;

  let statusText = STATUS_LABEL[item.status] || "";
  if (item.status === "uploading") statusText += ` · ${Math.round((item.progress || 0) * 100)}%`;
  if (item.status === "ready") statusText = "Pronto para aprovar";
  if (item.status === "error") statusText = "Erro";

  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: 14, display: "flex", gap: 14, flexWrap: "wrap", maxWidth: "100%", boxSizing: "border-box", overflow: "hidden" }}>
      <div style={{ width: item.finalUrls?.length > 1 ? 200 : 150, minWidth: item.finalUrls?.length > 1 ? 200 : 150, aspectRatio: isVideo ? "9 / 16" : "4 / 5", background: "#09070B", borderRadius: 10, overflow: "hidden", position: "relative" }}>
        {item.finalUrls?.length > 1 ? (
          <div style={{ display: "flex", width: "100%", height: "100%", overflowX: "auto", scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch" }}>
            {item.finalUrls.map((u, i) => (
              <img key={u} src={u} alt={`Foto ${i + 1}`} style={{ flex: "0 0 100%", width: "100%", height: "100%", objectFit: "cover", scrollSnapAlign: "start" }} />
            ))}
          </div>
        ) : media && (isVideo && item.finalUrl
          ? <video key={media} src={media} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : isVideo
            ? <video src={media} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", opacity: busy ? 0.5 : 1 }} />
            : <img src={media} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: busy ? 0.5 : 1 }} />)}
        {item.finalUrls?.length > 1 && (
          <div style={{ position: "absolute", left: 8, bottom: 8, fontSize: 11, padding: "3px 8px", borderRadius: 999, background: "rgba(0,0,0,0.6)", color: "#fff", pointerEvents: "none" }}>Desliza · {item.finalUrls.length} fotos</div>
        )}
        {busy && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Loader2 size={26} color={C.red} style={{ animation: "spin 1s linear infinite" }} />
          </div>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 220, maxWidth: "100%", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {isVideo ? <VideoIcon size={14} color={C.steel} /> : <ImageIcon size={14} color={C.steel} />}
          <span style={{ fontSize: 12, color: C.steel }}>{item.kind}{item.assets?.length > 1 ? ` · ${item.assets.length} fotos` : ""}{item.nicho ? ` · ${item.nicho}` : ""}</span>
          <span style={{ marginLeft: "auto", fontSize: 12, color: statusColor, display: "flex", alignItems: "center", gap: 6 }}>
            {item.status === "ready" ? <Sparkles size={13} /> : null}
            {statusText}
          </span>
        </div>

        {item.edicao && (
          <div style={{ fontSize: 12, color: C.steel, marginTop: 6 }}>
            Edição da IA: {item.edicao.estilo}
          </div>
        )}

        {(item.status === "ready" || item.status === "sending") && (
          <>
            {templates.length > 1 && (
              <>
                <label style={labelStyle}>Template</label>
                <select
                  value={item.templateId || activeTemplate || templates[0].id}
                  disabled={item.status !== "ready"}
                  onChange={(e) => { onChange({ templateId: e.target.value }); onNewCaption(e.target.value); }}
                  aria-label="Template" style={{ ...inputStyle, boxSizing: "border-box" }}
                >
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <div style={{ color: C.steel, fontSize: 12, marginTop: 4 }}>Ao mudar, a legenda é escrita outra vez com este template.</div>
              </>
            )}
            <label style={labelStyle}>Legenda</label>
            <textarea
              value={item.legenda || ""} rows={5} disabled={item.status !== "ready"}
              onChange={(e) => onChange({ legenda: e.target.value })}
              style={{ ...inputStyle, resize: "vertical", opacity: item.status === "ready" ? 1 : 0.7 }}
            />
            <label style={labelStyle}>Hashtags</label>
            <input
              type="text" value={item.hashtags || ""} disabled={item.status !== "ready"}
              onChange={(e) => onChange({ hashtags: e.target.value })}
              style={{ ...inputStyle, opacity: item.status === "ready" ? 1 : 0.7 }}
            />
          </>
        )}

        {item.status === "ready" && item.kind === "Carrossel" && item.assets?.length > 1 && (
          <ReelFromPhotos onCreate={onToReel} />
        )}

        {item.status === "ready" && isVideo && item.asset && (
          <MusicPicker item={item} onApply={onApplyMusic} />
        )}

        {item.error && (
          <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10, display: "flex", gap: 8 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{item.error}</span>
          </div>
        )}

        {item.status === "ready" && (
          <>
            <label style={labelStyle}>Publicar em (opcional)</label>
            <input
              type="datetime-local" value={item.scheduleAt || ""}
              onChange={(e) => onChange({ scheduleAt: e.target.value })}
              style={{ ...inputStyle, maxWidth: 240 }}
            />
            <div style={{ color: C.steel, fontSize: 12, marginTop: 4 }}>
              {item.scheduleAt ? "Sai à hora escolhida." : "Vazio: sai no próximo horário livre do template."}
            </div>
          </>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          {item.status === "ready" && (
            <>
              <button type="button" style={primaryBtn} onClick={onApprove}><Check size={15} /> Aprovar</button>
              <button type="button" style={ghostBtn} onClick={onNewCaption}><RefreshCw size={14} /> Nova legenda</button>
            </>
          )}
          {item.status === "error" && (
            <button type="button" style={ghostBtn} onClick={onRetry}><RefreshCw size={14} /> Tentar outra vez</button>
          )}
          {!busy && (
            <button type="button" style={ghostBtn} onClick={onRemove}>
              {item.status === "ready" ? <XIcon size={14} /> : <Trash2 size={14} />}
              {item.status === "ready" ? "Rejeitar" : "Remover"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- definições ---------- */

function SettingsPanel({ account, onSaved, onClose }) {
  const toDraft = (t) => ({ ...t, nichosText: (t.nichos || []).join(", ") });
  const [templates, setTemplates] = useState(() => {
    const b = account.profile.business;
    if (Array.isArray(b.templates) && b.templates.length) return b.templates.map(toDraft);
    const { templates: _t, activeTemplate: _a, ...rest } = b;
    return [toDraft({
      id: "t1", name: rest.nome || "Template 1", ...rest,
      publishDays: account.profile.publishDays, publishHour: account.profile.publishHour, publishMinute: account.profile.publishMinute || 0, autoApprove: account.profile.autoApprove,
    })];
  });
  const [activeId, setActiveId] = useState(() => account.profile.business.activeTemplate || null);
  const [selId, setSelId] = useState(() => account.profile.business.activeTemplate || (account.profile.business.templates?.[0]?.id) || "t1");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const draft = templates.find((t) => t.id === selId) || templates[0];
  const currentActive = templates.find((t) => t.id === activeId) ? activeId : templates[0].id;
  const set = (fields) => setTemplates((ts) => ts.map((t) => (t.id === draft.id ? { ...t, ...fields } : t)));
  const toggleDay = (d) => set({ publishDays: draft.publishDays.includes(d) ? draft.publishDays.filter((x) => x !== d) : [...draft.publishDays, d].sort() });
  const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const addTemplate = (copy) => {
    const id = newId();
    const base = copy ? { ...draft, name: `${draft.name} (cópia)` } : { name: `Template ${templates.length + 1}`, nome: "", publishDays: [2, 4, 6], publishHour: 11, publishMinute: 0, autoApprove: false, nichosText: "" };
    setTemplates((ts) => [...ts, { ...base, id }]);
    setSelId(id);
  };
  const removeTemplate = () => {
    if (templates.length < 2) return;
    const rest = templates.filter((t) => t.id !== draft.id);
    setTemplates(rest);
    setSelId(rest[0].id);
    if (currentActive === draft.id) setActiveId(rest[0].id);
  };

  const save = async () => {
    setSaving(true);
    setMessage("");
    try {
      const snapshot = await callApi("/api/profile", {
        templates: templates.map(({ nichosText, ...t }) => ({ ...t, nichos: nichosText.split(",").map((n) => n.trim()).filter(Boolean) })),
        activeTemplate: currentActive,
      }, "PUT");
      onSaved(snapshot);
      setMessage("Guardado.");
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    try {
      await callApi("/api/delete-account", { confirm: confirmText });
      const { supabase } = await import("./lib/supabase.js");
      await supabase.auth.signOut();
    } catch (err) {
      setMessage(err.message);
    }
  };

  return (
    <div style={{ marginTop: 18, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: 22 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 0, gap: 8, flexWrap: "wrap" }}>
        <h3 className="osw" style={{ fontSize: 15, textTransform: "uppercase", margin: 0 }}>Templates</h3>
        {PROFILE_PRESETS.map((p) => (
          <button key={p.id} type="button" style={ghostBtn} onClick={() => set({ ...p.profile, nichosText: p.profile.nichos.join(", ") })}>
            {p.label}
          </button>
        ))}
      </div>
      <p style={{ color: C.steel, fontSize: 12, margin: "6px 0 0" }}>
        Guarda vários templates com configurações diferentes. A IA usa o template ativo para escrever e o horário dele para publicar.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {templates.map((t) => {
          const sel = t.id === draft.id;
          return (
            <button
              key={t.id} type="button" onClick={() => setSelId(t.id)}
              style={{ ...ghostBtn, background: sel ? "rgba(255,59,92,0.12)" : "transparent", borderColor: sel ? C.red : "rgba(255,255,255,0.14)", color: sel ? C.text : C.steel }}
            >
              {t.name || "Sem nome"}{t.id === currentActive ? " ● ativo" : ""}
            </button>
          );
        })}
        <button type="button" style={ghostBtn} onClick={() => addTemplate(false)}>+ Novo</button>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button type="button" style={ghostBtn} disabled={draft.id === currentActive} onClick={() => setActiveId(draft.id)}>Usar este template</button>
        <button type="button" style={ghostBtn} onClick={() => addTemplate(true)}>Duplicar</button>
        <button type="button" style={{ ...ghostBtn, color: "#FF8A65" }} disabled={templates.length < 2} onClick={removeTemplate}>Apagar</button>
      </div>
      <label style={labelStyle}>Nome do template</label>
      <input type="text" value={draft.name || ""} onChange={(e) => set({ name: e.target.value })} style={inputStyle} placeholder="Ex.: Motas clássicas" />

      <label style={labelStyle}>Nome do negócio</label>
      <input type="text" value={draft.nome || ""} onChange={(e) => set({ nome: e.target.value })} style={inputStyle} />
      <label style={labelStyle}>O que faz o negócio</label>
      <textarea rows={3} value={draft.descricao || ""} onChange={(e) => set({ descricao: e.target.value })} style={{ ...inputStyle, resize: "vertical" }} />
      <label style={labelStyle}>Tom de voz</label>
      <input type="text" value={draft.tom || ""} onChange={(e) => set({ tom: e.target.value })} style={inputStyle} />
      <label style={labelStyle}>Idioma das legendas</label>
      <select value={draft.idioma || "pt"} onChange={(e) => set({ idioma: e.target.value })} style={inputStyle}>
        {CAPTION_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      <label style={labelStyle}>Nichos (separados por vírgula)</label>
      <input type="text" value={draft.nichosText} onChange={(e) => set({ nichosText: e.target.value })} style={inputStyle} placeholder="Motas, Clássicos, Competição" />
      <label style={labelStyle}>Chamada para ação no fim da legenda</label>
      <input type="text" value={draft.cta || ""} onChange={(e) => set({ cta: e.target.value })} style={inputStyle} placeholder="Orçamento pelo WhatsApp." />
      <label style={labelStyle}>Estrutura da legenda</label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>
        {ESTRUTURAS.map((e) => (
          <button key={e.id} type="button" style={{ ...ghostBtn, padding: "6px 12px", fontSize: 13 }} onClick={() => set({ estrutura: e.text })}>{e.name}</button>
        ))}
      </div>
      <textarea
        rows={8} value={draft.estrutura || ""} onChange={(e) => set({ estrutura: e.target.value })}
        placeholder="Escreve as partes da legenda, uma por linha, por ordem. Se deixares vazio, a IA usa a estrutura emotiva."
        style={{ ...inputStyle, resize: "vertical" }}
      />
      <div style={{ color: C.steel, fontSize: 12, marginTop: 4 }}>
        Escolhe um modelo e ajusta o texto à tua maneira. Cada template tem a sua estrutura.
      </div>
      <label style={labelStyle}>Pontos-chave (o que a IA deve fazer em cada legenda)</label>
      <textarea
        rows={3} value={draft.pontosChave || ""} onChange={(e) => set({ pontosChave: e.target.value })}
        placeholder="ex.: destacar o antes e depois; mencionar o acabamento; convidar a pedir orçamento"
        style={{ ...inputStyle, resize: "vertical" }}
      />
      <label style={labelStyle}>Hashtags base</label>
      <input type="text" value={draft.hashtagsBase || ""} onChange={(e) => set({ hashtagsBase: e.target.value })} style={inputStyle} />

      <h3 className="osw" style={{ fontSize: 15, textTransform: "uppercase", margin: "26px 0 0" }}>Horário de publicação</h3>
      <p style={{ color: C.steel, fontSize: 12, margin: "6px 0 0" }}>
        Hora de Portugal. Cada post aprovado ocupa o próximo dia livre.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        {DAYS.map((label, d) => {
          const on = draft.publishDays.includes(d);
          return (
            <button
              key={label} type="button" onClick={() => toggleDay(d)}
              style={{ ...ghostBtn, background: on ? C.red : "transparent", color: on ? "#09070B" : C.text, borderColor: on ? C.red : "rgba(255,255,255,0.14)" }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <label style={labelStyle}>Hora de publicação</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input
          type="number" min={0} max={23} value={draft.publishHour} aria-label="Hora"
          onChange={(e) => set({ publishHour: Math.min(23, Math.max(0, Number(e.target.value) || 0)) })}
          style={{ ...inputStyle, maxWidth: 80 }}
        />
        <span style={{ fontWeight: 600 }}>:</span>
        <input
          type="number" min={0} max={59} value={String(draft.publishMinute ?? 0).padStart(2, "0")} aria-label="Minutos"
          onChange={(e) => set({ publishMinute: Math.min(59, Math.max(0, Number(e.target.value) || 0)) })}
          style={{ ...inputStyle, maxWidth: 80 }}
        />
        <span style={{ color: C.steel, fontSize: 12 }}>horas : minutos</span>
      </div>

      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 26, cursor: "pointer" }}>
        <input type="checkbox" checked={draft.autoApprove} onChange={(e) => set({ autoApprove: e.target.checked })} style={{ marginTop: 3 }} />
        <span style={{ fontSize: 14 }}>
          Publicar sem pedir aprovação
          <span style={{ display: "block", color: C.steel, fontSize: 12, marginTop: 2 }}>
            Cada post vai para a fila logo que a IA acaba. Recomendo manter desligado nas primeiras semanas,
            para veres as legendas antes de saírem.
          </span>
        </span>
      </label>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 22, flexWrap: "wrap" }}>
        <button type="button" style={primaryBtn} onClick={save} disabled={saving}>
          {saving ? <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={15} />} Guardar
        </button>
        {message && <span style={{ fontSize: 13, color: C.amber }}>{message}</span>}
      </div>

      <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 28, paddingTop: 16 }}>
        {!deleting ? (
          <button type="button" style={{ ...ghostBtn, color: "#FF8A65" }} onClick={() => setDeleting(true)}>
            <Trash2 size={14} /> Apagar a minha conta
          </button>
        ) : (
          <div>
            <p style={{ fontSize: 13, color: C.steel, margin: 0 }}>
              Isto apaga a conta, o perfil, a fila e as ligações às redes, e não se pode desfazer. Escreve APAGAR para confirmar.
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <input type="text" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} style={{ ...inputStyle, maxWidth: 160, marginTop: 0 }} />
              <button type="button" style={{ ...ghostBtn, color: "#FF8A65" }} disabled={confirmText !== "APAGAR"} onClick={deleteAccount}>Apagar tudo</button>
              <button type="button" style={ghostBtn} onClick={() => { setDeleting(false); setConfirmText(""); }}>Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


/* ---------- planos e preços (informativo: o pagamento ainda não está ligado) ---------- */

const PLAN_CARDS = [
  { id: "basico", name: "Básico", price: "19", items: ["1 negócio", "20 posts por mês", "Legendas e edição com IA", "Instagram, Facebook e TikTok"] },
  { id: "pro", name: "Pro", price: "29", featured: true, items: ["1 negócio", "Posts ilimitados", "Vários templates", "Legendas em 8 idiomas", "Instagram, Facebook e TikTok"] },
  { id: "agencia", name: "Agência", price: "59", items: ["Vários negócios na mesma conta", "Posts ilimitados", "Vários templates", "Legendas em 8 idiomas", "Apoio prioritário"] },
];

function PlansView({ current }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, maxWidth: 900 }}>
      {PLAN_CARDS.map((p) => (
        <div key={p.id} style={{ background: C.panel, border: `1px solid ${p.featured ? C.amber : C.line}`, borderRadius: 18, padding: 20, display: "flex", flexDirection: "column" }}>
          <div className="osw" style={{ fontSize: 15, textTransform: "uppercase", color: p.featured ? C.amber : C.steel }}>{p.name}</div>
          <div style={{ marginTop: 10, display: "flex", alignItems: "baseline", gap: 6 }}>
            <span className="osw" style={{ fontSize: 34 }}>{p.price} €</span>
            <span style={{ color: C.steel, fontSize: 13 }}>/ mês</span>
          </div>
          <div style={{ color: C.steel, fontSize: 12, marginTop: 2 }}>IVA incluído</div>
          <ul style={{ margin: "16px 0", paddingLeft: 18, fontSize: 14, lineHeight: 1.7, flex: 1 }}>
            {p.items.map((i) => <li key={i}>{i}</li>)}
          </ul>
          <button type="button" disabled style={{ ...ghostBtn, opacity: 0.6, cursor: "default", justifyContent: "center" }}>Em breve</button>
        </div>
      ))}
      {current && <div style={{ gridColumn: "1 / -1", color: C.steel, fontSize: 13 }}>Plano atual: {current}</div>}
    </div>
  );
}

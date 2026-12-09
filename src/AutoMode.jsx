import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Upload, Loader2, Check, CheckCheck, X as XIcon, RefreshCw, Settings, Sparkles, Clock,
  AlertTriangle, Image as ImageIcon, Video as VideoIcon, Trash2, Instagram, Link2,
} from "lucide-react";
import ConnectAccounts from "./ConnectAccounts.jsx";
import {
  PROFILE_PRESETS, loadItems, saveItems, makeId, formatSlot, callApi,
  uploadToCloudinary, finalUrl, analysisUrl, waitForAsset,
} from "./lib/autopilot.js";

/* Modo Automático: o utilizador só carrega fotos e vídeos.
   A IA analisa, escolhe a edição e escreve a legenda; depois de aprovado (ou logo, se o
   interruptor estiver ligado) o post entra na fila e a própria app publica-o no Instagram
   e no Facebook à hora marcada. */

const C = {
  panel: "#17111D", raised: "#241827", red: "#FF3B5C", amber: "#FFB21A",
  steel: "#A99CAD", text: "#FFF8F5", line: "rgba(255,255,255,0.08)", green: "#4CC38A",
};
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

export default function AutoMode({ user }) {
  const [account, setAccount] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [items, setItems] = useState(() => loadItems(user.id));
  const [showSettings, setShowSettings] = useState(false);
  const [showNetworks, setShowNetworks] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState("");

  const inputRef = useRef(null);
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
      if (acc && !usableNetworks(acc).length) setShowNetworks(true);
      else if (acc && !acc.profile.business.nome) setShowSettings(true);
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
    setShowNetworks((meta || tiktok || instagram) !== "ok");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const patch = useCallback((id, fields) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...fields } : i)));
  }, []);

  /* ---------- pipeline de um ficheiro ---------- */

  // Passo 2 e 3: a IA vê a imagem, sugere a edição e a legenda; depois geramos o ficheiro final.
  const analyzeAndEdit = useCallback(async (id, asset) => {
    patch(id, { status: "analyzing", error: "" });
    const preview = analysisUrl(asset);
    await waitForAsset(preview, "image", { timeoutMs: 60000, intervalMs: 2000 });
    const result = await callApi("/api/analyze", {
      imageUrl: preview, mediaType: asset.resourceType === "video" ? "video" : "image",
    });

    patch(id, { status: "editing" });
    const url = finalUrl(asset, result.edicao);
    await waitForAsset(url, asset.resourceType);

    const fields = {
      status: "ready", finalUrl: url, legenda: result.legenda, hashtags: result.hashtags,
      nicho: result.nicho, edicao: result.edicao, asset,
    };
    patch(id, fields);
    refresh();
    return fields;
  }, [patch, refresh]);

  // Impede que o mesmo post seja enviado duas vezes (duplo toque, "Aprovar todos" + auto-aprovação).
  const approve = useCallback(async (item) => {
    if (sendingRef.current.has(item.id)) return;
    sendingRef.current.add(item.id);
    patch(item.id, { status: "sending", error: "" });
    try {
      await callApi("/api/enqueue", {
        nicho: item.nicho, tipo: item.kind, url: item.finalUrl,
        legenda: item.legenda, hashtags: item.hashtags,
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
    const fields = await analyzeAndEdit(item.id, asset);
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
      setShowSettings(true);
      setNotice("Antes de começar, preenche o perfil do teu negócio.");
      return;
    }
    if (!usableNetworks(acc).length) {
      setShowNetworks(true);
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

  const retry = (item) => {
    if (item.asset) enqueueTask(() => finish(item, item.asset).catch((e) => patch(item.id, { status: "error", error: e.message })));
    else if (item.file) enqueueTask(() => runFile(item));
  };

  const newCaption = (item) => {
    if (!item.asset) return;
    enqueueTask(() => analyzeAndEdit(item.id, item.asset).catch((e) => patch(item.id, { status: "ready", error: e.message })));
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
  const ready = items.filter((i) => i.status === "ready");
  const upcoming = posts.filter((p) => p.status === "queued" || p.status === "processing");
  const history = posts.filter((p) => p.status === "published" || p.status === "failed");

  /* ---------- interface ---------- */

  if (showNetworks && account) {
    return (
      <ConnectAccounts
        account={account}
        onSaved={(snapshot) => setAccount(snapshot)}
        onRefresh={refresh}
        onContinue={() => setShowNetworks(false)}
      />
    );
  }

  return (
    <div className="nuar-auto" style={{ maxWidth: 1120, margin: "0 auto", padding: "36px clamp(16px, 3vw, 32px) 88px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <h1 className="osw" style={{ fontSize: 26, textTransform: "uppercase", margin: 0 }}>Modo automático</h1>
          <p style={{ color: C.steel, fontSize: 14, margin: "6px 0 0", maxWidth: 520 }}>
            Carrega fotografias e vídeos. A IA edita, escreve a legenda e a app publica nas tuas redes.
          </p>
          {account && (
            <p style={{ color: C.steel, fontSize: 12, margin: "6px 0 0" }}>
              {account.plan.label} · {account.plan.used.posts}/{account.plan.limits.posts} posts · {account.plan.used.ai}/{account.plan.limits.ai} análises
              {usableNetworks(account).length ? ` · ${usableNetworks(account).map((n) => n.label).join(", ")}` : ""}
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button type="button" style={ghostBtn} onClick={() => setShowNetworks((v) => !v)}>
            <Link2 size={15} /> Redes
          </button>
          <button type="button" style={ghostBtn} onClick={() => setShowSettings((v) => !v)}>
            <Settings size={15} /> Definições
          </button>
        </div>
      </div>

      {loadError && (
        <div style={{ marginTop: 16, color: "#FF8A65", fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertTriangle size={15} /> {loadError}
          <button type="button" style={ghostBtn} onClick={refresh}><RefreshCw size={13} /> Tentar outra vez</button>
        </div>
      )}

      {showSettings && account && (
        <SettingsPanel
          account={account}
          onSaved={(snapshot) => { setAccount(snapshot); setNotice("Definições guardadas."); }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {notice && (
        <div style={{ marginTop: 16, color: C.amber, fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertTriangle size={15} /> {notice}
        </div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        onClick={() => { setNotice(""); inputRef.current?.click(); }}
        style={{
          marginTop: 22, padding: "34px 20px", textAlign: "center", cursor: "pointer", borderRadius: 14,
          border: `2px dashed ${dragOver ? C.red : "rgba(255,255,255,0.18)"}`,
          background: dragOver ? "rgba(255,59,92,0.06)" : C.panel,
        }}
      >
        <Upload size={28} color={C.red} />
        <div className="osw" style={{ fontSize: 17, textTransform: "uppercase", marginTop: 10 }}>
          Carregar fotos e vídeos
        </div>
        <div style={{ color: C.steel, fontSize: 13, marginTop: 4 }}>Toca aqui ou arrasta vários ficheiros de uma vez</div>
        <input
          ref={inputRef} type="file" multiple accept="image/*,video/*" style={{ display: "none" }}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      {items.length > 0 && (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 22 }}>
            <div style={{ color: C.steel, fontSize: 13 }}>{ready.length} por aprovar</div>
            {ready.length > 1 && (
              <button type="button" style={primaryBtn} onClick={() => ready.forEach((i) => approve(i))}>
                <CheckCheck size={15} /> Aprovar todos
              </button>
            )}
          </div>
          <div style={{ marginTop: 14, display: "grid", gap: 14 }}>
            {items.map((item) => (
              <ItemCard
                key={item.id} item={item}
                onChange={(fields) => patch(item.id, fields)}
                onApprove={() => approve(item)} onRemove={() => remove(item.id)}
                onRetry={() => retry(item)} onNewCaption={() => newCaption(item)}
              />
            ))}
          </div>
        </>
      )}

      {upcoming.length > 0 && (
        <>
          <h2 className="osw" style={{ fontSize: 15, textTransform: "uppercase", margin: "28px 0 0" }}>Na fila de publicação</h2>
          <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
            {upcoming.map((p) => <QueueCard key={p.id} post={p} onCancel={() => cancelPost(p)} />)}
          </div>
        </>
      )}

      {history.length > 0 && (
        <>
          <h2 className="osw" style={{ fontSize: 15, textTransform: "uppercase", margin: "28px 0 0" }}>Já publicados</h2>
          <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
            {history.map((p) => <QueueCard key={p.id} post={p} />)}
          </div>
        </>
      )}

      {!items.length && !posts.length && account && (
        <div style={{ color: C.steel, fontSize: 13, textAlign: "center", padding: 28 }}>
          Ainda não há nada por aqui. Carrega a primeira foto ou vídeo.
        </div>
      )}
    </div>
  );
}

/* ---------- post já na fila / publicado ---------- */

function QueueCard({ post, onCancel }) {
  const isVideo = post.tipo === "Vídeo";
  const label = {
    queued: `Sai ${formatSlot(post.publish_at)}`,
    processing: "A publicar agora",
    published: `Publicado ${post.published_at ? formatSlot(post.published_at) : ""}`,
    failed: "Não foi publicado",
  }[post.status];
  const color = post.status === "published" ? C.green : post.status === "failed" ? "#FF8A65" : C.amber;
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12, display: "flex", gap: 12 }}>
      <div style={{ width: 64, height: isVideo ? 96 : 80, background: "#09070B", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
        {isVideo
          ? <video src={post.url} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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
          <button type="button" style={{ ...ghostBtn, marginTop: 10 }} onClick={onCancel}><Trash2 size={14} /> Cancelar</button>
        )}
      </div>
    </div>
  );
}

/* ---------- cartão de cada post em preparação ---------- */

function ItemCard({ item, onChange, onApprove, onRemove, onRetry, onNewCaption }) {
  const busy = BUSY.includes(item.status);
  const isVideo = item.kind === "Vídeo";
  const media = item.finalUrl || item.localUrl;
  const statusColor = item.status === "error" ? "#FF8A65" : item.status === "ready" ? C.amber : C.steel;

  let statusText = STATUS_LABEL[item.status] || "";
  if (item.status === "uploading") statusText += ` · ${Math.round((item.progress || 0) * 100)}%`;
  if (item.status === "ready") statusText = "Pronto para aprovar";
  if (item.status === "error") statusText = "Erro";

  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: 14, display: "flex", gap: 14, flexWrap: "wrap" }}>
      <div style={{ width: 150, minWidth: 150, aspectRatio: isVideo ? "9 / 16" : "4 / 5", background: "#09070B", borderRadius: 10, overflow: "hidden", position: "relative" }}>
        {media && (isVideo && item.finalUrl
          ? <video src={media} controls muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : isVideo
            ? <video src={media} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", opacity: busy ? 0.5 : 1 }} />
            : <img src={media} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: busy ? 0.5 : 1 }} />)}
        {busy && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Loader2 size={26} color={C.red} style={{ animation: "spin 1s linear infinite" }} />
          </div>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {isVideo ? <VideoIcon size={14} color={C.steel} /> : <ImageIcon size={14} color={C.steel} />}
          <span style={{ fontSize: 12, color: C.steel }}>{item.kind}{item.nicho ? ` · ${item.nicho}` : ""}</span>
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

        {item.error && (
          <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10, display: "flex", gap: 8 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{item.error}</span>
          </div>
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
      publishDays: account.profile.publishDays, publishHour: account.profile.publishHour, autoApprove: account.profile.autoApprove,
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
    const base = copy ? { ...draft, name: `${draft.name} (cópia)` } : { name: `Template ${templates.length + 1}`, nome: "", publishDays: [2, 4, 6], publishHour: 11, autoApprove: false, nichosText: "" };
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
    <div style={{ marginTop: 18, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 className="osw" style={{ fontSize: 17, textTransform: "uppercase", margin: 0 }}>Definições</h2>
        <button type="button" style={ghostBtn} onClick={onClose}><XIcon size={14} /> Fechar</button>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 26, gap: 8, flexWrap: "wrap" }}>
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
      <label style={labelStyle}>Nichos (separados por vírgula)</label>
      <input type="text" value={draft.nichosText} onChange={(e) => set({ nichosText: e.target.value })} style={inputStyle} placeholder="Motas, Clássicos, Competição" />
      <label style={labelStyle}>Chamada para ação no fim da legenda</label>
      <input type="text" value={draft.cta || ""} onChange={(e) => set({ cta: e.target.value })} style={inputStyle} placeholder="Orçamento pelo WhatsApp." />
      <label style={labelStyle}>Regras (o que a IA nunca deve fazer)</label>
      <textarea rows={2} value={draft.regras || ""} onChange={(e) => set({ regras: e.target.value })} style={{ ...inputStyle, resize: "vertical" }} />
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
      <label style={labelStyle}>Hora (0 a 23)</label>
      <input
        type="number" min={0} max={23} value={draft.publishHour}
        onChange={(e) => set({ publishHour: Math.min(23, Math.max(0, Number(e.target.value) || 0)) })}
        style={{ ...inputStyle, maxWidth: 110 }}
      />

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

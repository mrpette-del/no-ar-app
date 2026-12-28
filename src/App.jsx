import React, { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { saveManualDraft, loadManualDraft, clearManualDraft } from "./lib/manualDraft.js";
import { formatDateTime } from "./lib/i18n.js";
import {
  Upload, Music2, MessageSquareText, CalendarClock, Radio, ChevronRight, ChevronLeft,
  Check, Loader2, Image as ImageIcon, Video as VideoIcon, Play,
  Heart, MessageCircle, Send, Bookmark, MoreHorizontal, Sparkles, Clock, RefreshCw,
  Instagram, SlidersHorizontal, RotateCw, Crop, Facebook, Youtube, Link2, X as XIcon,
  LayoutDashboard, CreditCard, Plus, LogOut, Wand2, LayoutTemplate
} from "lucide-react";
import AutoMode from "./AutoMode.jsx";
import VideoEditor from "./VideoEditor.jsx";
import { buildEditedAsset } from "./lib/videoEdit.js";
import { callApi, uploadToCloudinary, finalUrl, waitForAsset } from "./lib/autopilot.js";
import { supabase, supabaseConfigured } from "./lib/supabase.js";

/* ---------- design tokens ----------
  bg deep:    #09070B   (sala de controlo, tom suavizado)
  bg panel:   #17111D
  bg raised:  #241827
  signal red: #FF3B5C   (luz "no ar")
  amber:      #FFB21A   (tally secundário)
  steel:      #A99CAD
  warm text:  #FFF8F5
  hairline:   rgba(255,255,255,0.08)
------------------------------------- */

const PLATFORMS = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "facebook", label: "Facebook" },
];

const TONES = [
  { id: "genuino", label: "Genuíno" },
  { id: "profissional", label: "Profissional" },
  { id: "divertido", label: "Divertido" },
  { id: "inspirador", label: "Inspirador" },
  { id: "elegante", label: "Elegante" },
];

const MOODS = [
  { id: "energetico", label: "Energético" },
  { id: "calmo", label: "Calmo / elegante" },
  { id: "divertido", label: "Divertido / leve" },
  { id: "epico", label: "Épico / aspiracional" },
];

const PLAYLISTS = {
  energetico: [
    { title: "Arranque", artist: "Sinal Aberto", mood: "eletrónica · pulsante", bpm: 128 },
    { title: "Contagem Decrescente", artist: "Estúdio 4", mood: "pop · animado", bpm: 122 },
    { title: "Primeira Fila", artist: "Rádio Norte", mood: "energia alta", bpm: 132 },
    { title: "Impulso", artist: "Antena Viva", mood: "eletrónica · directo", bpm: 126 },
  ],
  calmo: [
    { title: "Luz Suave", artist: "Estúdio 4", mood: "lo-fi · sereno", bpm: 82 },
    { title: "Enquadramento", artist: "Antena Viva", mood: "acústico · minimal", bpm: 76 },
    { title: "Segundo Take", artist: "Sinal Aberto", mood: "piano · calmo", bpm: 70 },
    { title: "Pausa", artist: "Rádio Norte", mood: "ambiente · suave", bpm: 68 },
  ],
  divertido: [
    { title: "Nos Bastidores", artist: "Rádio Norte", mood: "pop · leve", bpm: 110 },
    { title: "Take Dois", artist: "Estúdio 4", mood: "divertido · groove", bpm: 104 },
    { title: "Sorriso Aberto", artist: "Antena Viva", mood: "descontraído", bpm: 100 },
    { title: "Improviso", artist: "Sinal Aberto", mood: "leve · alegre", bpm: 108 },
  ],
  epico: [
    { title: "Grande Plano", artist: "Sinal Aberto", mood: "cinemático · build-up", bpm: 90 },
    { title: "No Ar", artist: "Antena Viva", mood: "épico · orquestral", bpm: 96 },
    { title: "Última Cena", artist: "Estúdio 4", mood: "intenso · crescendo", bpm: 92 },
    { title: "Transmissão", artist: "Rádio Norte", mood: "épico · sintetizadores", bpm: 98 },
  ],
};

const BEST_TIMES = {
  instagram: { days: [2, 4], hour: 10, note: "terças e quintas, entre as 9h e as 12h" },
  tiktok: { days: [2, 3, 4], hour: 19, note: "dias úteis, entre as 18h e as 21h" },
  facebook: { days: [2, 3, 4], hour: 11, note: "meio da manhã em dias úteis" },
};

// Formato de imagem/vídeo recomendado por rede social, para pré-selecionar o
// enquadramento certo automaticamente no passo de Edição.
const PLATFORM_ASPECT = {
  instagram: "4:5",
  tiktok: "9:16",
  facebook: "1:1",
};

const EDIT_PRESETS = [
  { id: "original", label: "Original", brightness: 100, contrast: 100, saturation: 100, hue: 0, sepia: 0 },
  { id: "vivido", label: "Vívido", brightness: 108, contrast: 118, saturation: 135, hue: 0, sepia: 0 },
  { id: "bw", label: "Mono P&B", brightness: 100, contrast: 112, saturation: 0, hue: 0, sepia: 0 },
  { id: "quente", label: "Quente", brightness: 104, contrast: 104, saturation: 112, hue: -6, sepia: 0.12 },
  { id: "frio", label: "Frio", brightness: 100, contrast: 106, saturation: 105, hue: 8, sepia: 0 },
  { id: "contraste", label: "Contraste", brightness: 98, contrast: 135, saturation: 108, hue: 0, sepia: 0 },
];

const ASPECTS = [
  { id: "1:1", label: "1:1", ratio: "1 / 1" },
  { id: "4:5", label: "4:5", ratio: "4 / 5" },
  { id: "9:16", label: "9:16", ratio: "9 / 16" },
  { id: "16:9", label: "16:9", ratio: "16 / 9" },
];

const DEMO_IMAGE_URL = "https://picsum.photos/id/1080/900/1125";

const STAGES = [
  { id: 1, label: "Carregar", icon: Upload },
  { id: 2, label: "Edição", icon: SlidersHorizontal },
  { id: 3, label: "Legenda", icon: MessageSquareText },
  { id: 4, label: "Som", icon: Music2 },
  { id: 5, label: "Agendar", icon: CalendarClock },
  { id: 6, label: "Publicar", icon: Radio },
];

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function nextBestSlot(platform, fromDate = new Date()) {
  const rule = BEST_TIMES[platform] || BEST_TIMES.instagram;
  const d = new Date(fromDate);
  d.setDate(d.getDate() + 1);
  d.setHours(rule.hour, 0, 0, 0);
  for (let i = 0; i < 10; i++) {
    if (rule.days.includes(d.getDay())) return new Date(d);
    d.setDate(d.getDate() + 1);
  }
  return d;
}

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatPtDate(date) {
  return formatDateTime(date);
}

function filterString(edit) {
  return `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturation}%) hue-rotate(${edit.hue}deg) sepia(${edit.sepia})`;
}

const NAV = [
  { id: "painel", label: "Painel", Icon: LayoutDashboard },
  { id: "publicar", label: "Publicar", Icon: Upload },
  { id: "rascunhos", label: "Rascunhos", Icon: Bookmark },
  { id: "agenda", label: "Agenda", Icon: CalendarClock },
  { id: "manual", label: "Manual", Icon: SlidersHorizontal },
  { id: "redes", label: "Redes", Icon: Link2 },
  { id: "definicoes", label: "Templates", Icon: LayoutTemplate },
  { id: "planos", label: "Planos", Icon: CreditCard },
];

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = a verificar, null = sem sessão
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    if (!supabase) { setSession(null); return undefined; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const [view, setView] = useState("painel"); // painel | publicar | manual | agenda | redes | definicoes

  const [step, setStep] = useState(1);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaURL, setMediaURL] = useState(DEMO_IMAGE_URL);
  const [mediaType, setMediaType] = useState("image");
  const [isDemo, setIsDemo] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [platform, setPlatform] = useState("instagram");

  const [edit, setEdit] = useState({ ...EDIT_PRESETS[0], aspect: "4:5", rotate: 0, preset: "original" });

  const [category, setCategory] = useState("");
  const [tone, setTone] = useState("genuino");

  const [mood, setMood] = useState("energetico");
  const [track, setTrack] = useState(null);

  const [captions, setCaptions] = useState([]);
  const [captionIdx, setCaptionIdx] = useState(0);
  const [customCaption, setCustomCaption] = useState("");
  const [loadingCaptions, setLoadingCaptions] = useState(false);
  const [captionError, setCaptionError] = useState(null);

  const [schedule, setSchedule] = useState(() => nextBestSlot("instagram"));
  const [publishError, setPublishError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);

  const fileInputRef = useRef(null);
  const uid = session?.user?.id;
  const draftReady = useRef(false);

  // Rascunho do modo manual: recupera ao reabrir a app.
  useEffect(() => {
    if (!uid) return;
    draftReady.current = false;
    loadManualDraft(uid).then((d) => {
      try {
      if (d?.file || d?.meta?.customCaption) {
        const m = d.meta;
        if (d.file) {
          setMediaFile(d.file);
          setMediaType(d.file.type.startsWith("video") ? "video" : "image");
          setMediaURL(URL.createObjectURL(d.file));
          setIsDemo(false);
        }
        if (m.customCaption) setCustomCaption(m.customCaption);
        if (m.platform) setPlatform(m.platform);
        if (m.edit && typeof m.edit === "object") setEdit((e) => ({ ...e, ...m.edit }));
        if (m.category) setCategory(m.category);
        if (m.tone) setTone(m.tone);
        if (m.track && !m.track.own) setTrack(m.track);
        if (m.step) setStep(Math.max(1, Math.min(5, Number(m.step) || 1)));
        if (m.schedule) { const dt = new Date(m.schedule); if (!Number.isNaN(dt.getTime()) && dt.getTime() > Date.now() + 600000) setSchedule(dt); }
      }
      } catch { clearManualDraft(uid); }
      draftReady.current = true;
    });
  }, [uid]);

  useEffect(() => {
    if (!uid || !draftReady.current || published) return;
    if (isDemo && !customCaption.trim()) { clearManualDraft(uid); return; }
    saveManualDraft(uid, { customCaption, platform, edit, category, tone, track, step, schedule }, isDemo ? null : mediaFile);
  }, [uid, mediaFile, isDemo, customCaption, platform, edit, category, tone, track, step, schedule, published]);

  useEffect(() => { if (uid && published) clearManualDraft(uid); }, [uid, published]);

  const handleFile = useCallback((file) => {
    if (!file) return;
    const type = file.type.startsWith("video") ? "video" : "image";
    setMediaFile(file);
    setMediaType(type);
    setMediaURL(URL.createObjectURL(file));
    setIsDemo(false);
    setCaptions([]);
    setCaptionIdx(0);
    setCustomCaption("");
    setEdit({ ...EDIT_PRESETS[0], aspect: PLATFORM_ASPECT[platform] || "4:5", rotate: 0, preset: "original" });
  }, [platform]);

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const changePlatform = (id) => {
    setPlatform(id);
    setSchedule(nextBestSlot(id));
    setEdit((e) => ({ ...e, aspect: PLATFORM_ASPECT[id] || e.aspect }));
  };

  // Música no modo manual: o vídeo com a música é preparado já no passo Som, para ouvires antes de confirmar.
  const [ve, setVe] = useState(null);          // edição de vídeo (vários vídeos, corte, sobreposição…)
  const [veOpen, setVeOpen] = useState(false);
  const uploads = useRef(new WeakMap());
  const uploadOnce = (file) => {
    if (!uploads.current.has(file)) {
      const p = uploadToCloudinary(file);
      p.catch(() => uploads.current.delete(file));
      uploads.current.set(file, p);
    }
    return uploads.current.get(file);
  };
  const [mix, setMix] = useState({ status: "idle" });
  const [mixTry, setMixTry] = useState(0);
  const fullReady = useRef(null);
  const mixPromise = useRef(null);
  const [musicUrl, setMusicUrl] = useState("");
  useEffect(() => {
    if (!(track?.file instanceof File)) { setMusicUrl(""); return undefined; }
    const u = URL.createObjectURL(track.file);
    setMusicUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [track]);
  useEffect(() => { setVe(null); }, [mediaFile]);
  const veKey = ve ? JSON.stringify([ve.clips.map((c) => [c.file.name, c.file.size, c.start, c.end, c.role]), ve.transition, ve.fadeIn, ve.fadeOut, ve.pip]) : "";
  const editJson = JSON.stringify([edit.brightness, edit.contrast, edit.saturation]);
  const hasMusic = track?.file instanceof File;
  const mixKey = mediaFile && mediaType === "video" && (hasMusic || ve)
    ? `${mediaFile.name}|${mediaFile.size}|${hasMusic ? `${track.title}|${track.file.size}` : "-"}|${editJson}|${veKey}|${mixTry}` : "";
  const edicaoOf = () => ({
    ...cloudinaryEdit(edit),
  });
  useEffect(() => {
    if (!mixKey) { setMix({ status: "idle" }); return undefined; }
    let alive = true;
    setMix({ status: "working", key: mixKey });
    mixPromise.current = (async () => {
      try {
        const musicUp = hasMusic ? uploadOnce(track.file) : Promise.resolve(null);
        let asset;
        if (ve) {
          const ups = await Promise.all(ve.clips.map((c) => uploadOnce(c.file)));
          asset = buildEditedAsset(ve, ups);
        } else {
          asset = await uploadOnce(mediaFile);
        }
        const up = await musicUp;
        const music = up ? { publicId: up.publicId, volume: 70, keepOriginal: false } : null;
        // Para ouvires depressa, a pré-visualização é uma versão leve; a versão final prepara-se em segundo plano.
        const fullUrl = finalUrl(asset, edicaoOf(), music, 0);
        const previewUrl = finalUrl(asset, edicaoOf(), music, 0, undefined, true);
        await waitForAsset(previewUrl, "video", { intervalMs: 1000, timeoutMs: 300000 });
        fullReady.current = waitForAsset(fullUrl, "video", { intervalMs: 2000, timeoutMs: 900000 });
        fullReady.current.catch(() => {});
        if (alive) setMix({ status: "ready", key: mixKey, asset, url: previewUrl, fullUrl });
        return { asset, fullUrl };
      } catch (e) {
        if (alive) setMix({ status: "error", key: mixKey, error: e.message || "Não foi possível juntar a música." });
        throw e;
      }
    })();
    mixPromise.current.catch(() => {});
    return () => { alive = false; };
  }, [mixKey]);

  const canNext = useMemo(() => {
    if (step === 1) return !!mediaURL;
    if (step === 3) return customCaption.trim().length > 0;
    return true;
  }, [step, mediaFile, track, customCaption, mix, mixKey]);

  const goNext = () => setStep((s) => Math.min(6, s + 1));
  const goBack = () => setStep((s) => Math.max(1, s - 1));

  // Publicação manual a sério: envia o ficheiro, aplica a edição e põe o post na fila das redes ligadas.
  const handlePublish = async () => {
    if (!mediaFile) { setPublishError("Carrega primeiro uma fotografia ou um vídeo."); return; }
    if (!customCaption.trim()) { setPublishError("Escreve a legenda antes de confirmar."); return; }
    setPublishError("");
    setPublishing(true);
    try {
      const prepared = mixKey && mixPromise.current ? await mixPromise.current : null;
      const reuse = Boolean(prepared);
      const asset = reuse ? prepared.asset : await uploadOnce(mediaFile);
      const edicao = {
            ...cloudinaryEdit(edit),
      };
      let url;
      if (reuse) {
        url = prepared.fullUrl;
        await (fullReady.current || waitForAsset(url, "video", { timeoutMs: 900000 }));
      } else {
        let music = null;
        if (track?.file instanceof File && asset.resourceType === "video") {
          const up = await uploadToCloudinary(track.file);
          music = { publicId: up.publicId, volume: 70, keepOriginal: false };
        }
        url = finalUrl(asset, edicao, music, 0);
        await waitForAsset(url, asset.resourceType);
      }
      await callApi("/api/enqueue", {
        nicho: "manual", tipo: mediaType === "video" ? "Vídeo" : "Foto", url,
        legenda: customCaption.trim(), hashtags: "",
        publishAt: new Date(schedule).toISOString(),
      });
      setPublished(true);
    } catch (e) {
      setPublishError(e.message || "Não foi possível agendar a publicação.");
    } finally {
      setPublishing(false);
    }
  };

  if (session === undefined && supabaseConfigured) {
    return (
      <div style={{ background: "#09070B", color: "#A99CAD", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Sans', sans-serif" }}>
        A carregar…
      </div>
    );
  }

  if (recovery && session) {
    return <RecoveryScreen onDone={() => setRecovery(false)} />;
  }

  if (!session) {
    return <AuthScreen />;
  }

  return (
    <div
      className="nuar-theme"
      style={{
        background: "#09070B",
        color: "#FFF8F5",
        minHeight: "100vh",
        overflowX: "hidden",
        fontFamily: "'IBM Plex Sans', sans-serif",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
        .osw { font-family: 'Oswald', sans-serif; letter-spacing: 0.02em; }
        ::selection { background: #FF3B5C; color: #09070B; }
        input[type="text"]::placeholder, textarea::placeholder { color: #766A7B; }
        @keyframes spin { from { transform: rotate(0deg);} to { transform: rotate(360deg);} }
        @keyframes tallyPulse { 0%,100% { box-shadow: 0 0 8px 2px rgba(255,59,92,0.7); } 50% { box-shadow: 0 0 16px 6px rgba(255,59,92,0.9); } }
        input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #FF3B5C; cursor: pointer; }
        .nuar-theme { background: radial-gradient(ellipse at 12% 0%, rgba(255,83,65,.11), transparent 34%), radial-gradient(ellipse at 88% 0%, rgba(208,24,124,.10), transparent 30%), #09070B !important; }
        .nx-side { position: fixed; inset: 0 auto 0 0; width: 236px; padding: 22px 16px; display: flex; flex-direction: column; gap: 14px; background: rgba(13,9,16,.92); border-right: 1px solid rgba(255,255,255,.07); z-index: 30; backdrop-filter: blur(18px); }
        .nx-brand img { width: 56px; height: 56px; border-radius: 15px; box-shadow: 0 0 26px rgba(255,75,78,.22); display: block; }
        .nx-cta { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 14px; border: none; border-radius: 12px; cursor: pointer; font: 600 14px 'IBM Plex Sans', sans-serif; color: #160910; background: linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%); box-shadow: 0 8px 24px rgba(255,58,91,.28); }
        .nx-nav { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
        .nx-item { display: flex; align-items: center; gap: 12px; padding: 11px 12px; border-radius: 11px; border: none; background: transparent; color: #A99CAD; cursor: pointer; font: 500 14px 'IBM Plex Sans', sans-serif; text-align: left; }
        .nx-item:hover { background: rgba(255,255,255,.05); color: #FFF8F5; }
        .nx-item.on { background: rgba(255,59,92,.13); color: #FFF8F5; box-shadow: inset 3px 0 0 #FF3B5C; }
        .nx-logout { margin-top: auto; }
        .nx-top { display: none; }
        .nx-main { margin-left: 236px; min-height: 100vh; }
        @media (max-width: 1023px) {
          .nx-side { width: 76px; align-items: center; padding: 18px 10px; }
          .nx-label { display: none; }
          .nx-cta { width: 52px; height: 52px; padding: 0; }
          .nx-item { padding: 13px; }
          .nx-main { margin-left: 76px; }
        }
        @media (max-width: 639px) {
          .nx-side { inset: auto 0 0 0; width: auto; height: 64px; flex-direction: row; align-items: center; justify-content: space-around; padding: 6px 8px; gap: 0; border-right: none; border-top: 1px solid rgba(255,255,255,.09); }
          .nx-brand, .nx-logout { display: none; }
          .nx-nav { flex-direction: row; margin: 0; gap: 0; flex: 1; justify-content: space-around; }
          .nx-cta { position: absolute; right: 14px; bottom: 78px; width: 56px; height: 56px; border-radius: 50%; }
          .nx-item { padding: 10px; }
          .nx-item.on { box-shadow: none; }
          .nx-top { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; position: sticky; top: 0; z-index: 20; background: rgba(13,9,16,.9); backdrop-filter: blur(16px); border-bottom: 1px solid rgba(255,255,255,.07); }
          .nx-top img { width: 38px; height: 38px; border-radius: 11px; }
          .nx-main { margin-left: 0; padding-bottom: 150px; }
        }
        .nx-iconbtn { background: none; border: none; color: #A99CAD; cursor: pointer; padding: 8px; }
        .nuar-theme button { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease; }
        .nuar-theme button:not(:disabled):hover { transform: translateY(-1px); }
        .nuar-theme button[style*="linear-gradient"] { color: #160910 !important; box-shadow: 0 7px 22px rgba(255,58,91,.18); }
        .nuar-theme input, .nuar-theme textarea, .nuar-theme select { border-radius: 11px !important; }
        .nuar-auto { animation: nuarEnter .45s ease both; }
        @keyframes nuarEnter { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .nuar-auto button { border-radius: 11px !important; }
        .nuar-auto button[style*="linear-gradient"] { box-shadow: 0 8px 26px rgba(255,58,91,.2); }
        .nuar-auto img, .nuar-auto video { border-radius: 12px; }
        .nuar-theme .noar-grid { max-width: 1440px !important; padding-top: 34px !important; column-gap: 28px !important; }
        .nuar-theme .noar-pipeline { padding: 18px 12px !important; border: 1px solid rgba(255,255,255,.07); border-radius: 18px; background: rgba(24,16,29,.72); }
        .nuar-theme .noar-pipeline > div[style*="position: absolute"] { border-radius: 10px; }
        @media (max-width: 720px) {
          .nuar-theme .noar-grid { padding-top: 20px !important; }
        }
      `}</style>

      {/* NAVEGAÇÃO LATERAL (computador/tablet) e barra inferior (telemóvel) */}
      <aside className="nx-side">
        <div className="nx-brand">
          <img src="/nuar-logo.png" alt="NUAR" />
        </div>
        <button type="button" className="nx-cta" onClick={() => setView("publicar")}>
          <Plus size={18} /> <span className="nx-label">Nova publicação</span>
        </button>
        <nav className="nx-nav">
          {NAV.map(({ id, label, Icon }) => (
            <button key={id} type="button" onClick={() => setView(id)} className={view === id ? "nx-item on" : "nx-item"} aria-label={label}>
              <Icon size={20} /> <span className="nx-label">{label}</span>
            </button>
          ))}
        </nav>
        <button type="button" className="nx-item nx-logout" onClick={() => supabase.auth.signOut()} aria-label="Terminar sessão">
          <LogOut size={20} /> <span className="nx-label">Terminar sessão</span>
        </button>
      </aside>

      <header className="nx-top">
        <img src="/nuar-logo.png" alt="NUAR" />
        <button type="button" onClick={() => supabase.auth.signOut()} aria-label="Terminar sessão" className="nx-iconbtn"><LogOut size={20} /></button>
      </header>

      <main className="nx-main">
      <AutoMode key={session.user.id} user={session.user} view={view} onNavigate={setView} hidden={view === "manual"} />

      {/* MAIN GRID (modo manual) */}
      {view === "manual" && (
      <div
        style={{
          maxWidth: 1180, margin: "0 auto", padding: "28px 24px 80px",
          display: "grid", gridTemplateColumns: "1fr 340px",
          gridTemplateAreas: `"content preview"`, gap: 32,
        }}
        className="noar-grid"
      >
        <div style={{ gridArea: "content", minWidth: 0 }}>
          {step === 1 && (
            <StepUpload
              dragOver={dragOver} setDragOver={setDragOver} onDrop={onDrop}
              fileInputRef={fileInputRef} handleFile={handleFile}
              mediaURL={mediaURL} mediaType={mediaType} isDemo={isDemo}
              platform={platform} setPlatform={changePlatform}
            />
          )}
          {step === 2 && (
            <StepEdit mediaURL={mediaURL} mediaType={mediaType} edit={edit} setEdit={setEdit} platform={platform} ve={ve} mix={mix} mixKey={mixKey} onEditVideo={() => setVeOpen(true)} />
          )}
          {step === 2 && veOpen && mediaFile && (
            <VideoEditor mainFile={mediaFile} initial={ve} onClose={() => setVeOpen(false)} onSave={(v) => { setVe(v); setVeOpen(false); }} />
          )}
          {step === 3 && (
            <StepCaption customCaption={customCaption} setCustomCaption={setCustomCaption} mediaFile={mediaFile} mediaType={mediaType} />
          )}
          {step === 4 && <StepMusic track={track} setTrack={setTrack} mix={mix} mixKey={mixKey} mediaType={mediaType} onRetry={() => setMixTry((n) => n + 1)} mediaURL={mediaURL} musicUrl={ve ? "" : musicUrl} ve={ve} edit={edit} />}
          {step === 5 && <StepSchedule schedule={schedule} setSchedule={setSchedule} platform={platform} />}
          {step === 6 && (
            <StepReady
              mediaType={mediaType} caption={customCaption} track={track} schedule={schedule}
              platform={platform} edit={edit} publishing={publishing} published={published} onPublish={handlePublish} error={publishError}
            />
          )}

          {step === 6 && (
            <div style={{ display: "flex", marginTop: 16 }}>
              <button
                onClick={goBack} disabled={publishing || published}
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 8,
                  background: "transparent", border: "1px solid rgba(255,255,255,0.14)",
                  color: publishing || published ? "#65576B" : "#FFF8F5", cursor: publishing || published ? "default" : "pointer", fontSize: 14,
                }}
              >
                <ChevronLeft size={16} /> Voltar
              </button>
            </div>
          )}

          {step < 6 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 28 }}>
              <button
                onClick={goBack} disabled={step === 1}
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 8,
                  background: "transparent", border: "1px solid rgba(255,255,255,0.14)",
                  color: step === 1 ? "#65576B" : "#FFF8F5", cursor: step === 1 ? "default" : "pointer", fontSize: 14,
                }}
              >
                <ChevronLeft size={16} /> Voltar
              </button>
              <button
                onClick={goNext} disabled={!canNext} className="osw"
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "10px 22px", borderRadius: 8,
                  background: canNext ? "#FF3B5C" : "#2A2E36",
                  border: "none", color: canNext ? "#09070B" : "#8B7D90",
                  cursor: canNext ? "pointer" : "default", fontSize: 14, fontWeight: 600, textTransform: "uppercase",
                }}
              >
                Seguinte <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        <div style={{ gridArea: "preview", minWidth: 0 }}>
          <PhonePreview musicUrl={mixKey && !ve ? musicUrl : ""} mixUrl={mix.status === "ready" && mix.key === mixKey ? mix.url : ""} mediaURL={mediaURL} mediaType={mediaType} caption={customCaption} track={track} schedule={schedule} platform={platform} edit={edit} step={step} />
        </div>
      </div>
      )}

      </main>

      <style>{`
        @media (max-width: 980px) {
          .noar-grid {
            grid-template-columns: 1fr !important;
            grid-template-areas: "content" "preview" !important;
            row-gap: 28px !important;
            padding-left: 16px !important;
            padding-right: 16px !important;
            gap: 16px !important;
          }
          .noar-pipeline-label { display: none; }
          .noar-tagline { display: none; }
        }
      `}</style>
    </div>
  );
}

/* ---------------- VERTICAL PIPELINE (LEFT SIDEBAR) ---------------- */
function VerticalPipeline({ step, setStep }) {
  const progressPct = ((step - 1) / (STAGES.length - 1)) * 100;
  return (
    <div
      className="noar-pipeline"
      style={{ display: "flex", flexDirection: "column", position: "relative", paddingLeft: 2, alignSelf: "start" }}
    >
      <div
        style={{
          position: "absolute", top: 17, bottom: 17, left: 17, width: 2,
          background: "rgba(255,255,255,0.08)", zIndex: 0,
        }}
      />
      <div
        style={{
          position: "absolute", top: 17, left: 17, width: 2,
          background: "linear-gradient(180deg, #FF3B5C, #FFB21A)",
          height: `calc(${progressPct}% * ${(STAGES.length - 1) / STAGES.length})`,
          zIndex: 0, transition: "height 0.4s ease",
        }}
      />
      {STAGES.map((s, i) => {
        const Icon = s.icon;
        const active = s.id === step;
        const done = s.id < step;
        return (
          <div
            key={s.id}
            onClick={() => done && setStep(s.id)}
            style={{
              display: "flex", alignItems: "center", gap: 12, zIndex: 1,
              cursor: done ? "pointer" : "default",
              marginBottom: i < STAGES.length - 1 ? 26 : 0,
            }}
          >
            <div
              style={{
                width: 34, height: 34, minWidth: 34, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: active || done ? "#FF3B5C" : "#17111D",
                border: active || done ? "none" : "1px solid rgba(255,255,255,0.16)",
                boxShadow: active ? "0 0 0 4px rgba(255,59,92,0.18)" : "none",
                transition: "all 0.3s ease",
              }}
            >
              {done ? <Check size={15} color="#09070B" /> : <Icon size={15} color={active ? "#09070B" : "#A99CAD"} />}
            </div>
            <span
              className="osw noar-pipeline-label"
              style={{
                fontSize: 12, textTransform: "uppercase", whiteSpace: "nowrap",
                color: active ? "#FFF8F5" : "#A99CAD", fontWeight: active ? 600 : 400,
              }}
            >
              {String(s.id).padStart(2, "0")} {s.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- STEP 1: UPLOAD ---------------- */
function StepUpload({ dragOver, setDragOver, onDrop, fileInputRef, handleFile, mediaURL, mediaType, isDemo, platform, setPlatform }) {
  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Carregar imagem/vídeo</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 20 }}>Escolhe o ficheiro e a plataforma de destino.</p>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        style={{
          borderRadius: 12, background: dragOver ? "rgba(255,59,92,0.06)" : "#17111D",
          border: `1px solid ${dragOver ? "#FF3B5C" : "rgba(255,255,255,0.1)"}`,
          padding: mediaURL ? 20 : 40, textAlign: "center", transition: "all 0.2s ease",
        }}
      >
        {mediaURL ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            {isDemo && (
              <span
                className="osw"
                style={{
                  fontSize: 10.5, textTransform: "uppercase", color: "#FFB21A",
                  border: "1px solid rgba(255,176,32,0.4)", borderRadius: 20, padding: "3px 10px",
                }}
              >
                Imagem de exemplo — só para testar a app
              </span>
            )}
            {mediaType === "image" ? (
              <img src={mediaURL} alt="preview" style={{ maxHeight: 220, maxWidth: "100%", borderRadius: 8, objectFit: "contain" }} />
            ) : (
              <video src={mediaURL} style={{ maxHeight: 220, maxWidth: "100%", borderRadius: 8 }} controls />
            )}
            <label
              htmlFor="no-ar-media-input"
              style={{
                display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600,
                color: "#FF3B5C", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer",
              }}
            >
              <ImageIcon size={13} /> Escolher outra da galeria
            </label>
          </div>
        ) : (
          <label
            htmlFor="no-ar-media-input"
            className="osw"
            style={{
              display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600,
              textTransform: "uppercase", color: "#09070B", background: "linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%)",
              padding: "12px 22px", borderRadius: 8, cursor: "pointer",
            }}
          >
            <Upload size={16} /> Carregar ficheiro
          </label>
        )}
        {!mediaURL && <div style={{ fontSize: 12, color: "#A99CAD", marginTop: 10 }}>JPG, PNG, MP4 — até 200MB</div>}
        <input
          id="no-ar-media-input"
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden", pointerEvents: "none" }}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}

/* ---------------- STEP 2: EDIT ---------------- */
function StepEdit({ mediaURL, mediaType, edit, setEdit, platform, ve, mix, mixKey, onEditVideo }) {
  const recommendedAspect = PLATFORM_ASPECT[platform];
  const applyPreset = (preset) => {
    setEdit((e) => ({ ...e, brightness: preset.brightness, contrast: preset.contrast, saturation: preset.saturation, hue: preset.hue, sepia: preset.sepia, preset: preset.id }));
  };
  const updateSlider = (key, value) => {
    setEdit((e) => ({ ...e, [key]: value, preset: "personalizado" }));
  };

  if (!mediaURL) {
    return (
      <div>
        <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Edição</h2>
        <p style={{ color: "#A99CAD", fontSize: 14 }}>Carrega primeiro uma imagem ou vídeo no passo anterior.</p>
      </div>
    );
  }

  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Edição</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 20 }}>Ajusta o enquadramento e a cor antes de continuar.</p>

      <div
        style={{
          width: "100%", maxWidth: 320, margin: "0 auto 22px", borderRadius: 12, overflow: "hidden",
          background: "#000", aspectRatio: ASPECTS.find((a) => a.id === edit.aspect)?.ratio || "4 / 5",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        {mediaType === "image" ? (
          <img src={mediaURL} alt="edit preview" style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterString(edit), transform: `rotate(${edit.rotate}deg)` }} />
        ) : (
          <video src={mediaURL} muted loop autoPlay playsInline style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterString(edit), transform: `rotate(${edit.rotate}deg)` }} />
        )}
      </div>

      {mediaType === "video" && (
        <div style={{ marginBottom: 20 }}>
          <button
            type="button" onClick={onEditVideo} className="osw"
            style={{ width: "100%", padding: "12px 14px", borderRadius: 12, fontSize: 15, textTransform: "uppercase", cursor: "pointer", border: "1px solid #FF3B5C", background: "rgba(255,59,92,0.12)", color: "#FFF8F5" }}
          >
            {ve ? `Editar vídeo (${ve.clips.length} ${ve.clips.length === 1 ? "vídeo" : "vídeos"})` : "Editar vídeo"}
          </button>
          <div style={{ color: "#A99CAD", fontSize: 12, marginTop: 6 }}>Junta vários vídeos, corta, põe um vídeo pequeno por cima, escolhe transições e entrada/saída suaves.</div>
          {ve && mixKey && mix.key === mixKey && mix.status === "working" && <div style={{ color: "#A99CAD", fontSize: 13, marginTop: 10 }}>A preparar a pré-visualização do vídeo editado…</div>}
          {ve && mixKey && mix.key === mixKey && mix.status === "error" && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{mix.error}</div>}
          {ve && mixKey && mix.key === mixKey && mix.status === "ready" && (
            <div style={{ marginTop: 12 }}>
              <div style={{ color: "#6FCF97", fontSize: 13, marginBottom: 6 }}>Vídeo editado:</div>
              <video key={mix.url} src={mix.url} controls playsInline preload="metadata" style={{ width: "100%", maxWidth: 240, borderRadius: 10, background: "#000" }} />
            </div>
          )}
        </div>
      )}

      <div style={{ marginBottom: 20 }}>
        <span className="osw" style={{ fontSize: 13, textTransform: "uppercase", color: "#A99CAD" }}>Filtro</span>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          {EDIT_PRESETS.map((p) => (
            <button
              key={p.id} onClick={() => applyPreset(p)}
              style={{
                padding: "8px 16px", borderRadius: 20, fontSize: 13,
                border: edit.preset === p.id ? "1px solid #FF3B5C" : "1px solid rgba(255,255,255,0.14)",
                background: edit.preset === p.id ? "rgba(255,59,92,0.1)" : "#17111D",
                color: edit.preset === p.id ? "#FFF8F5" : "#A99CAD", cursor: "pointer",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <span className="osw" style={{ fontSize: 13, textTransform: "uppercase", color: "#A99CAD" }}>
          Enquadramento {recommendedAspect && <span style={{ textTransform: "none", color: "#FFB21A", fontWeight: 400 }}>· {recommendedAspect} recomendado para esta plataforma</span>}
        </span>
        <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
          {ASPECTS.map((a) => (
            <button
              key={a.id} onClick={() => setEdit((e) => ({ ...e, aspect: a.id }))}
              style={{
                display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 20, fontSize: 13,
                border: edit.aspect === a.id ? "1px solid #FF3B5C" : "1px solid rgba(255,255,255,0.14)",
                background: edit.aspect === a.id ? "rgba(255,59,92,0.1)" : "#17111D",
                color: edit.aspect === a.id ? "#FFF8F5" : "#A99CAD", cursor: "pointer",
              }}
            >
              <Crop size={12} /> {a.label}{a.id === recommendedAspect ? " ★" : ""}
            </button>
          ))}
          <button
            onClick={() => setEdit((e) => ({ ...e, rotate: (e.rotate + 90) % 360 }))}
            style={{
              display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 20, fontSize: 13,
              border: "1px solid rgba(255,255,255,0.14)", background: "#17111D", color: "#A99CAD", cursor: "pointer",
            }}
          >
            <RotateCw size={12} /> Rodar
          </button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <SliderRow label="Brilho" value={edit.brightness} min={60} max={140} onChange={(v) => updateSlider("brightness", v)} />
        <SliderRow label="Contraste" value={edit.contrast} min={60} max={160} onChange={(v) => updateSlider("contrast", v)} />
        <SliderRow label="Saturação" value={edit.saturation} min={0} max={180} onChange={(v) => updateSlider("saturation", v)} />
      </div>
    </div>
  );
}

function SliderRow({ label, value, min, max, onChange }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#A99CAD", marginBottom: 6 }}>
        <span className="osw" style={{ textTransform: "uppercase" }}>{label}</span>
        <span>{value}%</span>
      </div>
      <input
        type="range" min={min} max={max} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: "#FF3B5C" }}
      />
    </div>
  );
}

/* ---------------- STEP 3: CAPTION ---------------- */
// Miniatura JPEG (até 1024 px) da foto ou de um fotograma do vídeo, em base64 (sem o prefixo).
function thumbnailBase64(file, mediaType) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const done = (el, w, h) => {
      const scale = Math.min(1, 1024 / Math.max(w, h));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8).split(",")[1]);
    };
    const fail = () => { URL.revokeObjectURL(url); reject(new Error("Não consegui ler o ficheiro neste telemóvel.")); };
    if (mediaType === "video") {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "metadata"; v.src = url;
      const timer = setTimeout(fail, 20000);
      const shoot = () => { clearTimeout(timer); done(v, v.videoWidth, v.videoHeight); };
      v.onerror = () => { clearTimeout(timer); fail(); };
      v.onloadedmetadata = () => {
        // Alguns telemóveis só mostram o fotograma depois de "tocar" um instante.
        v.onseeked = shoot;
        try { v.currentTime = Math.min(1, (v.duration || 1) / 2) || 0.1; } catch { shoot(); }
      };
      v.load();
    } else {
      const img = new Image();
      img.onload = () => done(img, img.naturalWidth, img.naturalHeight);
      img.onerror = fail;
      img.src = url;
    }
  });
}

function StepCaption({ customCaption, setCustomCaption, mediaFile, mediaType }) {
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    callApi("/api/profile", null, "GET")
      .then((acc) => {
        if (!alive) return;
        const b = acc?.profile?.business || {};
        const list = Array.isArray(b.templates) ? b.templates : [];
        setTemplates(list);
        setTemplateId(b.activeTemplate || list[0]?.id || "");
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const generate = async () => {
    if (!mediaFile) { setError("Carrega primeiro uma fotografia ou um vídeo."); return; }
    setError("");
    try {
      setBusy("A escrever a legenda…");
      const imageData = await thumbnailBase64(mediaFile, mediaType);
      const result = await callApi("/api/analyze", {
        imageData, mediaType: mediaType === "video" ? "video" : "image",
        ...(templateId ? { templateId } : {}),
      });
      setCustomCaption([result.legenda, result.hashtags].filter(Boolean).join("\n\n"));
    } catch (e) {
      setError(e.message || "Não foi possível criar a legenda.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Legenda</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 18 }}>Escreve a legenda e as hashtags do teu post, ou cria-a com IA.</p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        {templates.length > 1 && (
          <select
            value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Template"
            style={{ background: "#17111D", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, padding: "10px 12px", color: "#FFF8F5", fontSize: 14, maxWidth: "100%" }}
          >
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <button
          type="button" onClick={generate} disabled={Boolean(busy)} className="osw"
          style={{
            display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 10, cursor: busy ? "default" : "pointer",
            border: "1px solid rgba(255,59,92,0.6)", background: "rgba(255,59,92,0.12)", color: "#FFF8F5", fontSize: 14,
          }}
        >
          {busy ? <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> : <Sparkles size={15} />}
          {busy || "Criar legenda com IA"}
        </button>
      </div>
      {error && <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 10 }}>{error}</div>}

      <textarea
        value={customCaption} onChange={(e) => setCustomCaption(e.target.value)}
        placeholder="Escreve aqui a tua legenda." rows={10}
        style={{
          width: "100%", boxSizing: "border-box", background: "#17111D", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10,
          padding: 14, color: "#FFF8F5", fontSize: 14, lineHeight: 1.5,
          fontFamily: "'IBM Plex Sans', sans-serif", resize: "vertical",
        }}
      />
    </div>
  );
}

/* ---------------- STEP 4: MUSIC ---------------- */
/* Pré-visualização instantânea: o vídeo do telemóvel (sem o som original) com a música a tocar em sincronia. */
function SyncedPreview({ videoSrc, audioSrc, filter, maxWidth }) {
  const vRef = useRef(null);
  const aRef = useRef(null);
  const sync = () => {
    const v = vRef.current; const a = aRef.current;
    if (!v || !a) return;
    if (Math.abs(a.currentTime - v.currentTime) > 0.3) { try { a.currentTime = v.currentTime; } catch { /* ainda não carregou */ } }
  };
  return (
    <div style={{ width: "100%", maxWidth: maxWidth || "none", height: "100%" }}>
      <video
        ref={vRef} src={videoSrc} controls muted playsInline preload="auto"
        style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: maxWidth ? 12 : 0, background: "#000", filter }}
        onPlay={() => { const a = aRef.current; if (a) { sync(); a.volume = 0.7; a.play().catch(() => {}); } }}
        onPause={() => aRef.current?.pause()}
        onSeeked={sync}
        onTimeUpdate={sync}
        onEnded={() => { const a = aRef.current; if (a) { a.pause(); a.currentTime = 0; } }}
      />
      <audio ref={aRef} src={audioSrc} preload="auto" />
    </div>
  );
}

/* Converte os controlos de edição (100 = original, como no CSS) para o Cloudinary.
   O e_brightness do Cloudinary soma luz e lava as cores muito mais depressa do que o filtro do ecrã,
   por isso o brilho e o contraste são suavizados; a saturação mantém-se. */
function cloudinaryEdit(edit) {
  const clamp = (v) => Math.max(-100, Math.min(100, Math.round(v)));
  return {
    brilho: clamp((edit.brightness - 100) * 0.3),
    contraste: clamp((edit.contrast - 100) * 0.6),
    saturacao: clamp((edit.saturation - 100) * 0.9),
  };
}

function StepMusic({ track, setTrack, mix, mixKey, mediaType, onRetry, mediaURL, musicUrl, edit, ve }) {
  const galleryRef = useRef(null);
  const filesRef = useRef(null);
  const [musicErr, setMusicErr] = useState("");
  const pickFile = async (file) => {
    if (!file) return;
    setMusicErr("");
    if (file.size > 25 * 1024 * 1024) { setMusicErr("O ficheiro é grande demais (máximo 25 MB)."); return; }
    try {
      // Copia para a memória já: nalguns telemóveis o ficheiro da galeria deixa de poder ser lido depois.
      const data = await file.arrayBuffer();
      const copy = new File([data], file.name || "musica.mp3", { type: file.type || "audio/mpeg" });
      setTrack({ title: file.name.replace(/\.[^.]+$/, "").slice(0, 40), artist: "A minha música", own: true, file: copy });
    } catch {
      setMusicErr("Não consegui ler o ficheiro. Tenta o outro botão.");
    }
  };
  // Biblioteca Openverse (música livre de direitos): pesquisa, ouvir e usar.
  const [lib, setLib] = useState({ open: false, q: "", loading: false, tracks: [], error: "", busy: "", playing: "" });
  const libAudio = useRef(null);
  useEffect(() => () => libAudio.current?.pause(), []);
  const libSearch = async (q = lib.q) => {
    setLib((l) => ({ ...l, open: true, loading: true, error: "" }));
    try {
      const d = await callApi("/api/music", { q });
      setLib((l) => ({ ...l, loading: false, tracks: d.tracks || [], error: d.tracks?.length ? "" : "Não há músicas para esta pesquisa." }));
    } catch (e) {
      setLib((l) => ({ ...l, loading: false, tracks: [], error: e.message }));
    }
  };
  const libPlay = (t) => {
    libAudio.current?.pause();
    if (lib.playing === t.id) { setLib((l) => ({ ...l, playing: "" })); return; }
    libAudio.current = new Audio(t.previewUrl);
    libAudio.current.play().catch(() => {});
    libAudio.current.onended = () => setLib((l) => ({ ...l, playing: "" }));
    setLib((l) => ({ ...l, playing: t.id }));
  };
  const libUse = async (t) => {
    libAudio.current?.pause();
    setMusicErr("");
    setLib((l) => ({ ...l, busy: t.id, playing: "" }));
    try {
      const up = await callApi("/api/music", { action: "import", url: t.sourceUrl });
      const r = await fetch(`https://res.cloudinary.com/${up.cloudName}/video/upload/${up.publicId}.mp3`);
      if (!r.ok) throw new Error("Não consegui obter a música importada.");
      const file = new File([await r.arrayBuffer()], `${t.title.slice(0, 40)}.mp3`, { type: "audio/mpeg" });
      setTrack({ title: t.title.slice(0, 40), artist: t.creator || "Biblioteca", own: true, file });
      setLib((l) => ({ ...l, busy: "", open: false }));
    } catch (e) {
      setMusicErr(e.message);
      setLib((l) => ({ ...l, busy: "" }));
    }
  };
  const ownBtn = {
    display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 10, cursor: "pointer",
    border: "1px solid rgba(255,59,92,0.6)", background: "rgba(255,59,92,0.12)", color: "#FFF8F5", fontSize: 14,
  };
  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Som</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 16 }}>Escolhe a música do teu telemóvel ou da biblioteca (opcional).</p>

      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <input ref={galleryRef} type="file" accept="audio/*" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={filesRef} type="file" accept=".mp3,.m4a,.aac,.wav,.ogg,.flac" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" style={ownBtn} onClick={() => galleryRef.current?.click()}><Music2 size={15} /> Escolher música da galeria</button>
        <button type="button" style={ownBtn} onClick={() => filesRef.current?.click()}><Upload size={15} /> Carregar música de um diretório</button>
        <button type="button" style={ownBtn} onClick={() => (lib.open ? setLib((l) => ({ ...l, open: false })) : libSearch())}><Music2 size={15} /> Biblioteca</button>
      </div>
      {lib.open && (
        <div style={{ marginBottom: 14, padding: 12, borderRadius: 12, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.03)" }}>
          <form onSubmit={(e) => { e.preventDefault(); libSearch(); }} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input
              type="text" value={lib.q} onChange={(e) => setLib((l) => ({ ...l, q: e.target.value }))}
              placeholder="Pesquisar (ex.: calm, energetic, rock)"
              style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.15)", background: "#0B0910", color: "#FFF8F5", fontSize: 14 }}
            />
            <button type="submit" style={{ ...ownBtn, padding: "8px 12px" }}>Pesquisar</button>
          </form>
          {lib.loading && <div style={{ color: "#A99CAD", fontSize: 13 }}>A carregar…</div>}
          {!lib.loading && lib.error && <div style={{ color: "#FF8A65", fontSize: 13 }}>{lib.error}</div>}
          <div style={{ display: "grid", gap: 8 }}>
            {lib.tracks.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: "8px 10px" }}>
                <button type="button" onClick={() => libPlay(t)} style={{ ...ownBtn, padding: "6px 10px", fontSize: 13 }}>{lib.playing === t.id ? "Parar" : "Ouvir"}</button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</div>
                  {t.creator && <div style={{ fontSize: 12, color: "#A99CAD", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.creator}</div>}
                </div>
                <button type="button" disabled={Boolean(lib.busy)} onClick={() => libUse(t)} style={{ ...ownBtn, padding: "6px 10px", fontSize: 13 }}>{lib.busy === t.id ? "A importar…" : "Usar"}</button>
              </div>
            ))}
          </div>
          <div style={{ color: "#A99CAD", fontSize: 11, marginTop: 8 }}>Música livre de direitos (CC0 / domínio público), via Openverse.</div>
        </div>
      )}
      {track?.own && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", marginBottom: 14, borderRadius: 10, border: "1px solid #FF3B5C", background: "rgba(255,59,92,0.08)", fontSize: 14 }}>
          <Check size={16} color="#FF3B5C" /> <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{track.title}</span>
        </div>
      )}

      {track?.own && (
        <div style={{ marginBottom: 14 }}>
          <button type="button" onClick={() => setTrack(null)} style={{ ...ownBtn, padding: "8px 12px", fontSize: 13 }}>Sem música</button>
        </div>
      )}
      {mixKey && ve && (
        <div style={{ marginBottom: 14 }}>
          {mix.key === mixKey && mix.status === "working" && <div style={{ color: "#A99CAD", fontSize: 13 }}>A preparar o vídeo editado{track?.own ? " com a música" : ""}… podes esperar aqui para ouvir.</div>}
          {mix.key === mixKey && mix.status === "ready" && (
            <div>
              <div style={{ color: "#6FCF97", fontSize: 13, marginBottom: 6 }}>Pré-visualização do vídeo editado{track?.own ? " com a música" : ""}:</div>
              <video key={mix.url} src={mix.url} controls playsInline preload="metadata" style={{ width: "100%", maxWidth: 240, borderRadius: 10, background: "#000" }} />
            </div>
          )}
          {mix.key === mixKey && mix.status === "error" && (
            <div>
              <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 8 }}>{mix.error}</div>
              <button type="button" onClick={onRetry} style={{ ...ownBtn, padding: "8px 12px", fontSize: 13 }}>Tentar outra vez</button>
            </div>
          )}
        </div>
      )}
      {mixKey && musicUrl && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ color: "#A99CAD", fontSize: 13, marginBottom: 8 }}>Ouve já: o vídeo com a música. Se estiver bem, carrega em Seguinte.</div>
          <SyncedPreview videoSrc={mediaURL} audioSrc={musicUrl} filter={filterString(edit)} maxWidth={260} />
          {mix.key === mixKey && mix.status === "working" && (
            <div style={{ color: "#A99CAD", fontSize: 12, marginTop: 8 }}>A preparar o vídeo final em segundo plano… podes continuar.</div>
          )}
          {mix.key === mixKey && mix.status === "ready" && (
            <div style={{ color: "#6FCF97", fontSize: 12, marginTop: 8 }}>Vídeo final pronto.</div>
          )}
          {mix.key === mixKey && mix.status === "error" && (
            <div style={{ marginTop: 8 }}>
              <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 8 }}>{mix.error}</div>
              <button type="button" onClick={onRetry} style={{ ...ownBtn, padding: "8px 12px", fontSize: 13 }}>Tentar outra vez</button>
            </div>
          )}
        </div>
      )}
      {track?.own && mediaType !== "video" && (
        <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 14 }}>A música só pode ser juntada a vídeos.</div>
      )}
      {musicErr && <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 10 }}>{musicErr}</div>}
      <p style={{ color: "#A99CAD", fontSize: 13 }}>
        A música escolhida substitui o som original do vídeo. Ouves o resultado logo que a escolhes; o vídeo final prepara-se em segundo plano. Se não escolheres música, o vídeo mantém o som original. Usa só música de que tenhas os direitos.
      </p>
    </div>
  );
}

/* ---------------- STEP 5: SCHEDULE ---------------- */
function StepSchedule({ schedule, setSchedule, platform }) {
  const rule = BEST_TIMES[platform] || BEST_TIMES.instagram;
  const platformLabel = PLATFORMS.find((p) => p.id === platform)?.label;
  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Agendar</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 20 }}>Escolhe quando isto vai para o ar.</p>

      <label className="osw" style={{ fontSize: 12, textTransform: "uppercase", color: "#A99CAD" }}>Data e hora de publicação</label>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
        <Clock size={16} color="#FF3B5C" />
        <input
          type="datetime-local" value={toLocalInputValue(schedule)}
          onChange={(e) => setSchedule(new Date(e.target.value))}
          style={{
            background: "#17111D", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 8,
            padding: "10px 12px", color: "#FFF8F5", fontSize: 14, colorScheme: "dark",
          }}
        />
      </div>
      <p style={{ fontSize: 13, color: "#A99CAD", marginTop: 14 }}>
        Vai para o ar: <b style={{ color: "#FFF8F5" }}>{formatPtDate(schedule)}</b>
      </p>
    </div>
  );
}

/* ---------------- STEP 6: READY ---------------- */
function StepReady({ mediaType, caption, track, schedule, platform, edit, publishing, published, onPublish, error }) {
  const [nets, setNets] = useState(null);
  useEffect(() => {
    let alive = true;
    callApi("/api/profile", null, "GET").then((acc) => {
      if (!alive) return;
      const labels = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
      const list = Object.keys(labels).filter((n) => {
        const c = acc.connections?.[n];
        return c?.connected && !c.needsReconnect && acc.profile?.networks?.[n] && (n !== "tiktok" || mediaType === "video");
      }).map((n) => labels[n]);
      setNets(list);
    }).catch(() => {});
    return () => { alive = false; };
  }, [mediaType]);
  const platformLabel = nets ? (nets.length ? nets.join(", ") : "Nenhuma rede ligada") : PLATFORMS.find((p) => p.id === platform)?.label;
  const presetLabel = EDIT_PRESETS.find((p) => p.id === edit.preset)?.label || "Personalizado";
  return (
    <div>
      <h2 className="osw" style={{ fontSize: 26, textTransform: "uppercase", marginBottom: 4 }}>Pronto a ir ao ar</h2>
      <p style={{ color: "#A99CAD", fontSize: 14, marginBottom: 20 }}>Revê tudo à direita e confirma o agendamento.</p>

      <div style={{ background: "#17111D", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <Row icon={mediaType === "video" ? VideoIcon : ImageIcon} label="Media" value={mediaType === "video" ? "Vídeo/Reel" : "Fotografia"} />
        <Row icon={Radio} label="Redes" value={platformLabel} />
        <Row icon={SlidersHorizontal} label="Edição" value={`${presetLabel} · ${edit.aspect}${edit.rotate ? ` · rodado ${edit.rotate}°` : ""}`} />
        <Row icon={MessageSquareText} label="Legenda" value={caption ? `${caption.slice(0, 60)}${caption.length > 60 ? "…" : ""}` : "—"} />
        <Row icon={Music2} label="Som" value={track ? `${track.title} · ${track.artist}` : "—"} />
        <Row icon={Clock} label="Agendado para" value={formatPtDate(schedule)} />
      </div>

      <button
        onClick={onPublish} disabled={publishing || published} className="osw"
        style={{
          marginTop: 22, width: "100%", padding: "14px", borderRadius: 10,
          background: published ? "#2E5C3E" : "#FF3B5C", border: "none",
          color: published ? "#D9F2E1" : "#09070B", fontSize: 15, fontWeight: 700, textTransform: "uppercase",
          cursor: publishing || published ? "default" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}
      >
        {publishing && <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />}
        {published ? <><Check size={16} /> Agendado</> : publishing ? "A agendar…" : "Confirmar agendamento"}
      </button>
      {error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{error}</div>}
    </div>
  );
}

function Row({ icon: Icon, label, value }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
      <Icon size={16} color="#FF3B5C" style={{ marginTop: 2, flexShrink: 0 }} />
      <div>
        <div className="osw" style={{ fontSize: 11, textTransform: "uppercase", color: "#A99CAD" }}>{label}</div>
        <div style={{ fontSize: 14, marginTop: 2 }}>{value}</div>
      </div>
    </div>
  );
}

/* ---------------- PHONE PREVIEW ---------------- */
function PhonePreview({ mediaURL, mixUrl, musicUrl, mediaType, caption, track, schedule, platform, edit, step }) {
  const [playing, setPlaying] = useState(false);
  const platformLabel = PLATFORMS.find((p) => p.id === platform)?.label;
  const ratio = ASPECTS.find((a) => a.id === edit.aspect)?.ratio || "4 / 5";
  return (
    <div>
      <div style={{ position: "sticky", top: 24 }}>
        <div className="osw" style={{ fontSize: 12, textTransform: "uppercase", color: "#A99CAD", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
          Pré-visualização
        </div>
        <div style={{ background: "#15171A", border: "6px solid #241827", borderRadius: 32, width: "100%", maxWidth: 300, margin: "0 auto", overflow: "hidden", boxShadow: "0 20px 50px rgba(0,0,0,0.5)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 12px 8px" }}>
            <div style={{ width: 30, height: 30, borderRadius: "50%", background: "linear-gradient(135deg,#FF3B5C,#FFB21A)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Radio size={14} color="#09070B" />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>a_tua_marca</div>
              <div style={{ fontSize: 10, color: "#A99CAD" }}>Publicação agendada</div>
            </div>
            <MoreHorizontal size={16} color="#A99CAD" />
          </div>

          <div style={{ width: "100%", aspectRatio: ratio, background: "#1C1E22", position: "relative", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            {mediaURL ? (
              mediaType === "image" ? (
                <img src={mediaURL} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterString(edit), transform: `rotate(${edit.rotate}deg)` }} />
              ) : (
                musicUrl ? (
                  <SyncedPreview videoSrc={mediaURL} audioSrc={musicUrl} filter={filterString(edit)} />
                ) : mixUrl ? (
                  <video key={mixUrl} src={mixUrl} controls playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover", background: "#000" }} />
                ) : (
                <>
                  <video src={mediaURL} style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterString(edit), transform: `rotate(${edit.rotate}deg)` }} muted loop playsInline
                    ref={(el) => { if (el) playing ? el.play()?.catch?.(() => {}) : el.pause(); }} />
                  <button onClick={() => setPlaying((p) => !p)} style={{ position: "absolute", inset: 0, background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {!playing && <div style={{ background: "rgba(0,0,0,0.5)", borderRadius: "50%", padding: 12 }}><Play size={20} color="#fff" /></div>}
                  </button>
                </>
                )
              )
            ) : (
              <span style={{ color: "#65576B", fontSize: 12 }}>o conteúdo aparece aqui</span>
            )}

            {track && (
              <div style={{ position: "absolute", left: 10, bottom: 10, display: "flex", alignItems: "center", gap: 6, background: "rgba(0,0,0,0.55)", borderRadius: 20, padding: "5px 10px" }}>
                <Music2 size={11} color="#fff" />
                <span style={{ fontSize: 10, color: "#fff", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {track.title} · {track.artist}
                </span>
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px 4px" }}>
            <Heart size={19} /><MessageCircle size={19} /><Send size={19} />
            <div style={{ flex: 1 }} />
            <Bookmark size={19} />
          </div>

          <div style={{ padding: "6px 12px 16px", fontSize: 12, lineHeight: 1.5, color: "#DCD8CE", whiteSpace: "pre-wrap" }}>
            {caption ? (
              <><b style={{ color: "#FFF8F5" }}>a_tua_marca</b> {caption.length > 140 ? caption.slice(0, 140) + "…" : caption}</>
            ) : (
              <span style={{ color: "#65576B" }}>a legenda aparece aqui</span>
            )}
          </div>
        </div>

        {step >= 5 && (
          <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#A99CAD" }}>
            <Clock size={13} color="#FFB21A" />
            Publicação agendada: <b style={{ color: "#FFF8F5" }}>{formatPtDate(schedule)}</b>
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= AUTH SCREEN (login / registo / recuperar) =================
   Autenticação real com Supabase: as palavras-passe nunca passam pela app nem ficam guardadas
   no código. O registo cria também o perfil e o teste gratuito (ver supabase/migrations). */
function authMessage(error) {
  const m = String(error?.message || "");
  if (/invalid login/i.test(m)) return "Email ou palavra-passe incorretos.";
  if (/already registered|already been registered/i.test(m)) return "Já existe uma conta com este email.";
  if (/password should be at least|weak/i.test(m)) return "A palavra-passe é demasiado curta (mínimo 8 caracteres).";
  if (/email not confirmed/i.test(m)) return "Confirma primeiro o teu email (verifica a caixa de entrada).";
  if (/rate limit|too many/i.test(m)) return "Demasiadas tentativas. Espera um pouco e tenta outra vez.";
  return "Não foi possível concluir. Tenta outra vez.";
}

function RecoveryScreen({ onDone }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) { setError("Mínimo 8 caracteres."); return; }
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) setError(authMessage(err)); else onDone();
  };
  return (
    <div style={{ background: "#09070B", color: "#FFF8F5", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "'IBM Plex Sans', sans-serif" }}>
      <form onSubmit={submit} style={{ width: "100%", maxWidth: 380 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Nova palavra-passe</h1>
        <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Pelo menos 8 caracteres"
          style={{ width: "100%", background: "#17111D", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 8, padding: "12px 14px", color: "#FFF8F5", fontSize: 14, marginTop: 16, boxSizing: "border-box" }} />
        {error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{error}</div>}
        <button type="submit" style={{ width: "100%", padding: 13, borderRadius: 8, border: "none", marginTop: 14, background: "linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%)", color: "#09070B", fontWeight: 600, textTransform: "uppercase", cursor: "pointer" }}>Guardar</button>
      </form>
    </div>
  );
}

function AuthScreen() {
  const [view, setView] = useState("login"); // "login" | "signup" | "forgot"
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => { try { return localStorage.getItem("noar_email") || ""; } catch { return ""; } });
  const [remember, setRemember] = useState(() => { try { return localStorage.getItem("noar_email") !== null; } catch { return true; } });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [forgotSent, setForgotSent] = useState(false);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const resetFields = () => {
    setPassword("");
    setConfirm("");
    setError("");
  };

  const switchView = (v) => {
    setView(v);
    setError("");
    setInfo("");
    setForgotSent(false);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!supabase) { setError("A app ainda não está configurada (falta o Supabase)."); return; }
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) { setError(authMessage(err)); return; }
    try { if (remember) localStorage.setItem("noar_email", email.trim()); else localStorage.removeItem("noar_email"); } catch { /* sem storage */ }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    if (!supabase) { setError("A app ainda não está configurada (falta o Supabase)."); return; }
    if (!name.trim() || !email.trim() || !password) {
      setError("Preenche todos os campos.");
      return;
    }
    if (password.length < 8) {
      setError("A palavra-passe tem de ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("As palavras-passe não coincidem.");
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.auth.signUp({
      email: email.trim(), password, options: { data: { name: name.trim() }, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (err) { setError(authMessage(err)); return; }
    // Com confirmação de email ligada no Supabase, não há sessão até o utilizador clicar no link.
    if (!data.session) { setError(""); setInfo("Enviámos um email de confirmação. Abre o link e depois inicia sessão."); setView("login"); }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("Indica o teu email.");
      return;
    }
    setError("");
    if (supabase) await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setForgotSent(true);
  };

  const inputStyle = {
    width: "100%", boxSizing: "border-box", background: "#17111D", border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: 8, padding: "12px 14px", color: "#FFF8F5", fontSize: 14,
    fontFamily: "'IBM Plex Sans', sans-serif", marginTop: 6,
  };
  const labelStyle = { fontSize: 12, textTransform: "uppercase", color: "#A99CAD", display: "block" };
  const primaryBtnStyle = {
    width: "100%", boxSizing: "border-box", padding: "13px", borderRadius: 8, border: "none", marginTop: 6,
    background: "linear-gradient(115deg, #FFB21A 0%, #FF5A32 42%, #FF176B 100%)", color: "#09070B", fontSize: 14, fontWeight: 600,
    textTransform: "uppercase", cursor: "pointer", letterSpacing: "0.02em",
  };
  const linkBtnStyle = {
    background: "none", border: "none", color: "#A99CAD", fontSize: 13,
    textDecoration: "underline", cursor: "pointer", padding: 0,
  };

  return (
    <div
      style={{
        background: "#09070B", color: "#FFF8F5", minHeight: "100vh",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "'IBM Plex Sans', sans-serif", padding: 24,
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
        .osw { font-family: 'Oswald', sans-serif; letter-spacing: 0.02em; }
      `}</style>

      <div style={{ width: "100%", maxWidth: 360 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}>
          <img src="/nuar-logo.png" alt="Logo" style={{ width: 88, height: 88, borderRadius: 20, display: "block" }} />
        </div>

        <div style={{ background: "#17111D", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 14, padding: 26 }}>
          {view === "login" && (
            <form onSubmit={handleLogin}>
              <h2 className="osw" style={{ fontSize: 20, textTransform: "uppercase", marginBottom: 18, textAlign: "center" }}>Entrar</h2>
              <label style={labelStyle}>Email
                <input type="email" name="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="tu@email.com" />
              </label>
              <label style={{ ...labelStyle, marginTop: 14 }}>Palavra-passe
                <input type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} placeholder="••••••••" />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13, color: "#C5CAD3", cursor: "pointer" }}>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ width: 16, height: 16, accentColor: "#FF3B5C" }} />
                Lembrar credenciais neste dispositivo
              </label>
              {error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{error}</div>}
              {info && <div style={{ color: "#4CC38A", fontSize: 13, marginTop: 10 }}>{info}</div>}
              <button type="submit" disabled={busy} style={primaryBtnStyle}>{busy ? "A entrar…" : "Entrar"}</button>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
                <button type="button" style={linkBtnStyle} onClick={() => { resetFields(); switchView("forgot"); }}>
                  Esqueceste-te da password?
                </button>
              </div>
              <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: "#A99CAD" }}>
                Ainda não tens conta?{" "}
                <button type="button" style={{ ...linkBtnStyle, color: "#FF3B5C" }} onClick={() => { resetFields(); switchView("signup"); }}>
                  Criar conta
                </button>
              </div>
              <div style={{ textAlign: "center", marginTop: 14, fontSize: 12, color: "#A99CAD" }}>
                <a href="/privacidade.html" style={{ color: "#A99CAD" }}>Privacidade</a> · <a href="/termos.html" style={{ color: "#A99CAD" }}>Termos</a>
              </div>
            </form>
          )}

          {view === "signup" && (
            <form onSubmit={handleSignup}>
              <h2 className="osw" style={{ fontSize: 20, textTransform: "uppercase", marginBottom: 18, textAlign: "center" }}>Criar conta</h2>
              <label style={labelStyle}>Nome
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} placeholder="O teu nome" />
              </label>
              <label style={{ ...labelStyle, marginTop: 14 }}>Email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="tu@email.com" />
              </label>
              <label style={{ ...labelStyle, marginTop: 14 }}>Palavra-passe
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} placeholder="••••••••" />
              </label>
              <label style={{ ...labelStyle, marginTop: 14 }}>Confirmar palavra-passe
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} style={inputStyle} placeholder="••••••••" />
              </label>
              {error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{error}</div>}
              <button type="submit" disabled={busy} style={primaryBtnStyle}>Criar conta</button>
              <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: "#A99CAD" }}>
                Já tens conta?{" "}
                <button type="button" style={{ ...linkBtnStyle, color: "#FF3B5C" }} onClick={() => { resetFields(); switchView("login"); }}>
                  Entrar
                </button>
              </div>
            </form>
          )}

          {view === "forgot" && (
            <form onSubmit={handleForgot}>
              <h2 className="osw" style={{ fontSize: 20, textTransform: "uppercase", marginBottom: 10, textAlign: "center" }}>Recuperar password</h2>
              {!forgotSent ? (
                <>
                  <p style={{ fontSize: 13, color: "#A99CAD", marginBottom: 14, textAlign: "center" }}>
                    Indica o teu email e enviamos instruções para redefinires a palavra-passe.
                  </p>
                  <label style={labelStyle}>Email
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="tu@email.com" />
                  </label>
                  {error && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 10 }}>{error}</div>}
                  <button type="submit" disabled={busy} style={primaryBtnStyle}>Enviar instruções</button>
                </>
              ) : (
                <div style={{ textAlign: "center", padding: "10px 0" }}>
                  <Check size={28} color="#FF3B5C" style={{ marginBottom: 10 }} />
                  <p style={{ fontSize: 14, color: "#FFF8F5" }}>
                    Se existir uma conta com o email <b>{email}</b>, vais receber instruções em breve.
                  </p>
                </div>
              )}
              <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: "#A99CAD" }}>
                <button type="button" style={{ ...linkBtnStyle, color: "#FF3B5C" }} onClick={() => { resetFields(); switchView("login"); }}>
                  Voltar a entrar
                </button>
              </div>
            </form>
          )}
        </div>

        <p style={{ fontSize: 11, color: "#766A7B", textAlign: "center", marginTop: 16, lineHeight: 1.5 }}>
          Esta é uma versão de demonstração — as contas ficam guardadas só enquanto a página estiver aberta.
        </p>
      </div>
    </div>
  );
}


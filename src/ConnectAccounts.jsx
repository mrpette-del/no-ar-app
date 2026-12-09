import React, { useState } from "react";
import { Instagram, Facebook, Youtube, X as XIcon } from "lucide-react";
import { callApi } from "./lib/autopilot.js";

/* Ecrã "Liga as tuas redes": ligações reais ao Instagram, Facebook (pela Meta) e TikTok.
   As restantes plataformas aparecem como "Em breve". */
const PLATFORMS = [
  { id: "instagram", label: "Instagram", icon: Instagram, color: "#E1306C", note: "Fotos e vídeos (Reels). Entras diretamente com a tua conta do Instagram (profissional: Business ou Creator)." },
  { id: "facebook", label: "Facebook", icon: Facebook, color: "#1877F2", note: "Fotos e vídeos na tua Página do Facebook." },
  { id: "tiktok", label: "TikTok", letter: "Tt", color: "#25F4EE", note: "Só vídeos. Até o TikTok aprovar a app, ficam privados (só tu os vês)." },
  { id: "linkedin", label: "LinkedIn", letter: "in", color: "#0A66C2", soon: true },
  { id: "youtube", label: "YouTube", icon: Youtube, color: "#FF0000", soon: true },
  { id: "x", label: "X", icon: XIcon, color: "#F1F0EC", soon: true },
  { id: "google-business", label: "Google Business", letter: "G", color: "#4285F4", soon: true },
  { id: "threads", label: "Threads", letter: "@", color: "#F1F0EC", soon: true },
];

const pill = { fontSize: 12, padding: "8px 16px", borderRadius: 20, cursor: "pointer" };

export default function ConnectAccounts({ account, onSaved, onRefresh, onContinue }) {
  const [networks, setNetworks] = useState(account.profile.networks);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState("");
  const conns = account.connections;
  const usable = ["instagram", "facebook", "tiktok"].filter((n) => conns[n].connected && !conns[n].needsReconnect).length;

  const toggle = async (id, on) => {
    const next = { ...networks, [id]: on };
    setNetworks(next);
    setMessage("");
    try {
      onSaved(await callApi("/api/profile", { networks: next }, "PUT"));
    } catch (err) {
      setNetworks(networks);
      setMessage(err.message);
    }
  };

  const connect = async (id) => {
    setErrors((e) => ({ ...e, [id]: "" }));
    setBusy(id);
    try {
      const { url } = await callApi(`/api/${id === "tiktok" ? "tiktok" : id === "instagram" ? "instagram" : "meta"}-connect`, {});
      window.location.href = url; // segue para o login da rede social
    } catch (err) {
      const notReady = /não tem a app/.test(err.message);
      setErrors((e) => ({
        ...e,
        [id]: notReady ? "Esta rede ainda não está ativada neste servidor: falta criar a app de programador e configurar as chaves." : err.message,
      }));
      setBusy("");
    }
  };

  const disconnect = async (id) => {
    try {
      await callApi(`/api/${id === "tiktok" ? "tiktok" : id === "instagram" ? "instagram" : "meta"}-disconnect`, {});
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const statusOf = (p) => {
    const c = conns[p.id];
    if (!c) return { text: "Em breve", color: "#565C66" };
    if (c.connected && !c.needsReconnect) {
      const who = p.id === "instagram" ? c.username && `@${c.username}` : p.id === "facebook" ? c.pageName : c.displayName;
      return { text: `Ligado${who ? ` · ${who}` : ""}`, color: "#8FD19E" };
    }
    return c.needsReconnect ? { text: "A ligação expirou", color: "#FF8A65" } : { text: "Não ligado", color: "#8B92A0" };
  };

  return (
    <div style={{ background: "#17181B", color: "#F1F0EC", minHeight: "100vh", fontFamily: "'IBM Plex Sans', sans-serif", padding: "32px 20px 60px" }}>
      <style>{`.osw { font-family: 'Oswald', sans-serif; letter-spacing: 0.02em; }`}</style>
      <div style={{ maxWidth: 480, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#3A3E46" }} />
          <span className="osw" style={{ fontSize: 20, fontWeight: 700, textTransform: "uppercase" }}>No Ar</span>
        </div>
        <h2 className="osw" style={{ fontSize: 24, textTransform: "uppercase", marginTop: 18, marginBottom: 6 }}>Liga as tuas redes</h2>
        <p style={{ color: "#8B92A0", fontSize: 14, marginBottom: 24 }}>
          Liga as contas onde a app vai publicar por ti. Podes ligar só uma, ou todas.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {PLATFORMS.map((p) => {
            const Icon = p.icon;
            const c = conns[p.id];
            const ok = c && c.connected && !c.needsReconnect;
            const st = statusOf(p);
            return (
              <div key={p.id} style={{ background: "#1F2226", border: ok ? "1px solid rgba(232,64,42,0.4)" : "1px solid rgba(255,255,255,0.1)", borderRadius: 12, padding: 14, opacity: p.soon ? 0.55 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 38, height: 38, minWidth: 38, borderRadius: "50%", background: p.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {Icon ? <Icon size={18} color="#17181B" /> : <span className="osw" style={{ color: "#17181B", fontSize: 13, fontWeight: 700 }}>{p.letter}</span>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{p.label}</div>
                    <div style={{ fontSize: 12, color: st.color }}>{st.text}</div>
                  </div>
                  {!p.soon && (ok ? (
                    <button type="button" onClick={() => disconnect(p.id)} style={{ ...pill, background: "transparent", border: "1px solid rgba(255,255,255,0.18)", color: "#8B92A0" }}>Desligar</button>
                  ) : (
                    <button type="button" onClick={() => connect(p.id)} className="osw" style={{ ...pill, background: "#E8402A", border: "none", color: "#17181B", fontWeight: 600, textTransform: "uppercase" }}>
                      {busy === p.id ? "A abrir…" : c?.needsReconnect ? "Religar" : "Ligar"}
                    </button>
                  ))}
                </div>
                {!p.soon && <p style={{ color: "#8B92A0", fontSize: 12, margin: "10px 0 0" }}>{p.note}</p>}
                {errors[p.id] && <p style={{ color: "#FF8A65", fontSize: 12, margin: "8px 0 0" }}>{errors[p.id]}</p>}
                {ok && (
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginTop: 10 }}>
                    <input type="checkbox" checked={networks[p.id]} onChange={(e) => toggle(p.id, e.target.checked)} />
                    Publicar aqui
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {message && <div style={{ color: "#FF8A65", fontSize: 13, marginTop: 14 }}>{message}</div>}

        <button type="button" onClick={onContinue} className="osw"
          style={{ width: "100%", marginTop: 28, padding: "14px", borderRadius: 10, border: "none", background: "#E8402A", color: "#17181B", fontSize: 15, fontWeight: 700, textTransform: "uppercase", cursor: "pointer" }}>
          {usable > 0 ? "Continuar" : "Continuar sem ligar agora"}
        </button>
      </div>
    </div>
  );
}

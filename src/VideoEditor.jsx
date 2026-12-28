import React, { useState, useRef, useEffect } from "react";

const BG = "#17111D";
const LINE = "rgba(255,255,255,0.14)";
const STEEL = "#A99CAD";
const RED = "#FF3B5C";
let seq = 0;
const newId = () => `c${Date.now().toString(36)}${seq++}`;

const chip = (active) => ({
  padding: "8px 14px", borderRadius: 20, fontSize: 13, cursor: "pointer",
  border: active ? `1px solid ${RED}` : `1px solid ${LINE}`,
  background: active ? "rgba(255,59,92,0.12)" : BG, color: active ? "#FFF8F5" : STEEL,
});
const small = { padding: "6px 10px", borderRadius: 8, border: `1px solid ${LINE}`, background: BG, color: "#FFF8F5", fontSize: 13, cursor: "pointer" };
const label = { fontSize: 13, textTransform: "uppercase", color: STEEL, display: "block", marginBottom: 8 };

export const TRANSITIONS = [
  { id: "corte", label: "Corte seco" },
  { id: "fade", label: "Fundido a negro (curto)" },
  { id: "fadelongo", label: "Fundido a negro (longo)" },
];

export function newClip(file) {
  return { id: newId(), file, url: URL.createObjectURL(file), duration: 0, start: 0, end: 0, role: "seq" };
}

const fmt = (n) => `${Number(n || 0).toFixed(1)} s`;

function ClipCard({ clip, index, total, onChange, onMove, onRemove }) {
  const onMeta = (e) => {
    const d = e.currentTarget.duration;
    if (Number.isFinite(d) && d > 0 && !clip.duration) onChange({ duration: d, end: d });
  };
  const max = clip.duration || 0;
  return (
    <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 10, marginBottom: 10, background: "rgba(255,255,255,0.03)" }}>
      <div style={{ display: "flex", gap: 10 }}>
        <video src={clip.url} controls playsInline preload="metadata" onLoadedMetadata={onMeta} style={{ width: 96, height: 128, objectFit: "cover", borderRadius: 8, background: "#000", flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{index + 1}. {clip.file.name}</div>
          <div style={{ fontSize: 12, color: STEEL, marginBottom: 6 }}>{max ? `Duração ${fmt(max)}` : "A ler…"}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={chip(clip.role === "seq")} onClick={() => onChange({ role: "seq" })}>Em sequência</button>
            <button type="button" style={chip(clip.role === "pip")} onClick={() => onChange({ role: "pip" })}>Sobreposição</button>
          </div>
        </div>
      </div>
      {max > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: STEEL }}>Corte: de {fmt(clip.start)} a {fmt(clip.end)} ({fmt(clip.end - clip.start)})</div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: STEEL, marginTop: 4 }}>
            Início
            <input type="range" min="0" max={max} step="0.1" value={clip.start} style={{ flex: 1 }}
              onChange={(e) => { const v = Math.min(Number(e.target.value), clip.end - 1); onChange({ start: Math.max(0, v) }); }} />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: STEEL }}>
            Fim&nbsp;&nbsp;
            <input type="range" min="0" max={max} step="0.1" value={clip.end} style={{ flex: 1 }}
              onChange={(e) => { const v = Math.max(Number(e.target.value), clip.start + 1); onChange({ end: Math.min(max, v) }); }} />
          </label>
        </div>
      )}
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <button type="button" style={small} disabled={index === 0} onClick={() => onMove(-1)}>↑ Subir</button>
        <button type="button" style={small} disabled={index === total - 1} onClick={() => onMove(1)}>↓ Descer</button>
        {total > 1 && <button type="button" style={{ ...small, marginLeft: "auto" }} onClick={onRemove}>Remover</button>}
      </div>
    </div>
  );
}

// Editor de vídeo do modo manual: vários vídeos, corte, sobreposição, transições e entrada/saída suaves.
export default function VideoEditor({ mainFile, initial, onSave, onClose }) {
  const [clips, setClips] = useState(() => (initial?.clips?.length ? initial.clips : [newClip(mainFile)]));
  const [transition, setTransition] = useState(initial?.transition || "corte");
  const [fadeIn, setFadeIn] = useState(initial?.fadeIn ?? false);
  const [fadeOut, setFadeOut] = useState(initial?.fadeOut ?? false);
  const [corner, setCorner] = useState(initial?.pip?.corner || "inf-dir");
  const [size, setSize] = useState(initial?.pip?.size || "medio");
  const [at, setAt] = useState(initial?.pip?.at ?? 0);
  const [err, setErr] = useState("");
  const inputRef = useRef(null);

  useEffect(() => () => {}, []);

  const patch = (id, p) => setClips((cs) => cs.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const move = (i, d) => setClips((cs) => { const a = [...cs]; const j = i + d; if (j < 0 || j >= a.length) return cs; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const remove = (id) => setClips((cs) => cs.filter((c) => c.id !== id));
  const add = (files) => {
    const vids = Array.from(files || []).filter((f) => f.type.startsWith("video/"));
    if (!vids.length) { setErr("Escolhe ficheiros de vídeo."); return; }
    setErr("");
    setClips((cs) => [...cs, ...vids.slice(0, Math.max(0, 8 - cs.length)).map(newClip)]);
  };

  const hasPip = clips.some((c) => c.role === "pip");
  const seqCount = clips.filter((c) => c.role === "seq").length;

  const save = () => {
    if (clips.some((c) => !c.duration)) { setErr("Espera que os vídeos terminem de carregar."); return; }
    if (!seqCount) { setErr("Tem de haver pelo menos um vídeo em sequência."); return; }
    if (clips.filter((c) => c.role === "pip").length > 1) { setErr("Só pode haver um vídeo de sobreposição."); return; }
    onSave({ clips, transition, fadeIn, fadeOut, pip: hasPip ? { corner, size, at: Number(at) || 0 } : null });
  };

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ background: "#0F0B14", border: `1px solid ${LINE}`, borderRadius: "16px 16px 0 0", padding: 16, width: "100%", maxWidth: 620, maxHeight: "92vh", overflowY: "auto", boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <strong className="osw" style={{ fontSize: 20, textTransform: "uppercase" }}>Editar vídeo</strong>
          <button type="button" style={small} onClick={onClose}>Fechar</button>
        </div>

        <span className="osw" style={label}>Vídeos ({clips.length}/8)</span>
        {clips.map((c, i) => (
          <ClipCard key={c.id} clip={c} index={i} total={clips.length} onChange={(p) => patch(c.id, p)} onMove={(d) => move(i, d)} onRemove={() => remove(c.id)} />
        ))}
        <input ref={inputRef} type="file" accept="video/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <button type="button" style={{ ...chip(false), borderColor: RED, width: "100%", marginBottom: 18 }} disabled={clips.length >= 8} onClick={() => inputRef.current?.click()}>+ Adicionar vídeos</button>

        {hasPip && (
          <div style={{ marginBottom: 18 }}>
            <span className="osw" style={label}>Sobreposição (vídeo pequeno por cima)</span>
            <div style={{ fontSize: 12, color: STEEL, marginBottom: 8 }}>O vídeo pequeno aparece por cima do primeiro vídeo da sequência e desaparece quando esse vídeo acaba.</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              {[["sup-esq", "Cima esq."], ["sup-dir", "Cima dir."], ["inf-esq", "Baixo esq."], ["inf-dir", "Baixo dir."]].map(([id, l]) => (
                <button key={id} type="button" style={chip(corner === id)} onClick={() => setCorner(id)}>{l}</button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              {[["pequeno", "Pequeno"], ["medio", "Médio"], ["grande", "Grande"]].map(([id, l]) => (
                <button key={id} type="button" style={chip(size === id)} onClick={() => setSize(id)}>{l}</button>
              ))}
            </div>
            <label style={{ fontSize: 13, color: STEEL }}>Aparece aos {Number(at).toFixed(1)} s
              <input type="range" min="0" max="30" step="0.5" value={at} onChange={(e) => setAt(e.target.value)} style={{ width: "100%" }} />
            </label>
          </div>
        )}

        <div style={{ marginBottom: 18 }}>
          <span className="osw" style={label}>Transições entre vídeos</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {TRANSITIONS.map((t) => <button key={t.id} type="button" style={chip(transition === t.id)} onClick={() => setTransition(t.id)}>{t.label}</button>)}
          </div>
          {seqCount < 2 && <div style={{ fontSize: 12, color: STEEL, marginTop: 6 }}>As transições só se notam com 2 ou mais vídeos em sequência.</div>}
        </div>

        <div style={{ marginBottom: 18 }}>
          <span className="osw" style={label}>Início e finalização</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={chip(fadeIn)} onClick={() => setFadeIn((v) => !v)}>Entrada suave</button>
            <button type="button" style={chip(fadeOut)} onClick={() => setFadeOut((v) => !v)}>Saída suave</button>
          </div>
        </div>

        {err && <div style={{ color: "#FF8A65", fontSize: 13, marginBottom: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" className="osw" style={{ ...chip(true), flex: 1, padding: 12 }} onClick={save}>Aplicar edição</button>
          {initial && <button type="button" style={{ ...chip(false), padding: 12 }} onClick={() => onSave(null)}>Remover edição</button>}
        </div>
      </div>
    </div>
  );
}

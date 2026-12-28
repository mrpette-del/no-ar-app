// Banda sonora: estilos disponíveis e a mistura de áudio no endereço do vídeo (Cloudinary).
export const MUSIC_STYLES = [
  "Inspiradora", "Motivacional", "Cinematográfica", "Energética", "Calma",
  "Alegre", "Elegante", "Épica", "Hip-hop", "Eletrónica", "Acústica", "Rock",
];

// Camada de áudio sobre o vídeo: corta no fim do vídeo, desce o som no final e ajusta o volume.
// music = { publicId, volume (0–100), keepOriginal }
export function musicParts(music, seconds, variant = 0, strip = !music?.keepOriginal) {
  if (!music?.publicId) return [];
  const id = music.publicId.replace(/\//g, ":");
  const vol = Math.round(Math.min(100, Math.max(0, Number(music.volume ?? 70))));
  const parts = [];
  if (strip) parts.push("ac_none");
  const d = seconds > 0 ? Number(seconds).toFixed(1) : "";
  // O Cloudinary é exigente com a ordem dos parâmetros: tentam-se 3 formas, da mais completa à mais simples.
  if (variant === 0) {
    parts.push(`l_audio:${id},so_0${d ? `,du_${d}` : ""}`);
    if (vol < 100) parts.push(`e_volume:${vol - 100}`);
    parts.push("e_fade:-2000", "fl_layer_apply");
  } else if (variant === 1) {
    parts.push(`l_audio:${id}`);
    if (vol < 100) parts.push(`e_volume:${vol - 100}`);
    parts.push(`fl_layer_apply,so_0${d ? `,du_${d}` : ""}`);
  } else {
    parts.push(`l_audio:${id}`, "fl_layer_apply");
  }
  return parts;
}

// Duração do vídeo final (montagem = soma dos excertos).
export function assetSeconds(asset) {
  if (asset?.slides?.length) return 0;
  if (asset?.segments?.length) return asset.segments.reduce((t, s) => t + s.dur, 0);
  return Number(asset?.duration) || 0;
}

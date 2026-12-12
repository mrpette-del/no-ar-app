// Banda sonora: estilos disponíveis e a mistura de áudio no endereço do vídeo (Cloudinary).
export const MUSIC_STYLES = [
  "Inspiradora", "Motivacional", "Cinematográfica", "Energética", "Calma",
  "Alegre", "Elegante", "Épica", "Hip-hop", "Eletrónica", "Acústica", "Rock",
];

// Camada de áudio sobre o vídeo: corta no fim do vídeo, desce o som no final e ajusta o volume.
// music = { publicId, volume (0–100), keepOriginal }
export function musicParts(music, seconds) {
  if (!music?.publicId) return [];
  const id = music.publicId.replace(/\//g, ":");
  const vol = Math.round(Math.min(100, Math.max(0, Number(music.volume ?? 70))));
  const parts = [];
  if (!music.keepOriginal) parts.push("ac_none");
  const dur = seconds > 0 ? `,du_${Number(seconds).toFixed(1)}` : "";
  parts.push(`l_audio:${id},so_0${dur}`);
  if (vol < 100) parts.push(`e_volume:${vol - 100}`);
  parts.push("e_fade:-2000", "fl_layer_apply");
  return parts;
}

// Duração do vídeo final (montagem = soma dos excertos).
export function assetSeconds(asset) {
  if (asset?.segments?.length) return asset.segments.reduce((t, s) => t + s.dur, 0);
  return Number(asset?.duration) || 0;
}

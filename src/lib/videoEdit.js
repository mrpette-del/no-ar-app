// Converte o que o editor de vídeo guardou (clips cortados, sobreposição, transições) num "asset"
// com excertos, que o montageUrl transforma num endereço do Cloudinary.
export function buildEditedAsset(ve, uploads) {
  const seg = (c, up) => {
    const start = Math.max(0, Math.round(c.start * 10) / 10);
    const maxDur = Math.max(1, (up.duration || c.duration) - start);
    const dur = Math.max(1, Math.min(Math.round((c.end - c.start) * 10) / 10, maxDur));
    return { publicId: up.publicId, start, dur };
  };
  const segments = [];
  let pip = null;
  ve.clips.forEach((c, i) => {
    const s = seg(c, uploads[i]);
    if (c.role === "pip") pip = { ...s, corner: ve.pip?.corner, size: ve.pip?.size, at: ve.pip?.at || 0 };
    else segments.push(s);
  });
  if (!segments.length) throw new Error("Tem de haver pelo menos um vídeo em sequência.");
  const cloudName = uploads[0].cloudName;
  return {
    cloudName, resourceType: "video", publicId: segments[0].publicId, segments,
    fx: { transition: ve.transition, fadeIn: ve.fadeIn, fadeOut: ve.fadeOut, pip },
  };
}
